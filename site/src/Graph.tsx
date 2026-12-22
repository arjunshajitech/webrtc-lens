import { isValue, type Metric, type Snapshot, type Stream } from '@lens/shared';
import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { clock, show } from './format';

interface Kind {
  title: string;
  /** Value at one sample; the previous sample is given for per-second numbers. */
  read: (now: Stream, before: Stream | undefined, seconds: number) => Metric;
  format: (m: Metric | undefined) => string;
  /** Smallest height of the scale, so tiny changes do not look dramatic. */
  minTop: number;
  /** A running total. Its scale starts at the lowest visible value, not at zero. */
  total?: boolean;
}

/** Rounds the top of the scale up to an easy number. */
function niceTop(max: number): number {
  const unit = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map((n) => n * unit).find((n) => n >= max) ?? max;
}

interface Props {
  history: Snapshot[];
  stream: Stream;
  /** Moment chosen with the slider of a saved report. */
  marker?: number | undefined;
}

/* ---------- All graphs, named as in chrome://webrtc-internals ---------- */

const plain = (unit: string) => (m: Metric | undefined) => {
  if (!isValue(m)) return show(m, '');
  const digits = Math.abs(m) >= 100 ? 0 : Math.abs(m) >= 1 ? 2 : 4;
  return m.toLocaleString(undefined, { maximumFractionDigits: digits }) + unit;
};

/** Current readings that go up and down. Every other number is a running total. */
const READINGS = /^(jitter|framesPerSecond|frameWidth|frameHeight|width|height|audioLevel|targetBitrate|roundTripTime|fractionLost|echoReturnLoss|echoReturnLossEnhancement|encodingIndex|playoutDelay)$/;
const SECONDS = /^(?!.*Squared).*(Delay|Time|Duration|jitter)$/;

/** [total, divided by, unit, multiplier]: average cost per frame or packet. */
const AVERAGES: [string, string, string, number][] = [
  ['totalEncodeTime', 'framesEncoded', 'ms', 1000],
  ['totalDecodeTime', 'framesDecoded', 'ms', 1000],
  ['totalProcessingDelay', 'framesDecoded', 'ms', 1000],
  ['totalAssemblyTime', 'framesAssembledFromMultiplePackets', 'ms', 1000],
  ['totalInterFrameDelay', 'framesDecoded', 'ms', 1000],
  ['totalPacketSendDelay', 'packetsSent', 'ms', 1000],
  ['jitterBufferDelay', 'jitterBufferEmittedCount', 'ms', 1000],
  ['qpSum', 'framesEncoded', '', 1],
  ['qpSum', 'framesDecoded', '', 1],
];

function change(name: string, now: Stream, before: Stream | undefined): number | null {
  const a = before?.raw[name];
  const b = now.raw[name];
  return a !== undefined && b !== undefined && b >= a ? b - a : null;
}

function allKinds(raw: Record<string, number>): Kind[] {
  const names = Object.keys(raw).sort((a, b) => Number(a.includes('.')) - Number(b.includes('.')) || a.localeCompare(b));
  const base = names.map((name): Kind => {
    const field = name.slice(name.indexOf('.') + 1);
    const reading = READINGS.test(field);
    return { title: name, read: (s) => s.raw[name] ?? null, format: plain(SECONDS.test(field) ? ' s' : ''), minTop: reading ? 0.01 : 1, total: !reading };
  });
  const perSecond = names.flatMap((name): Kind[] => {
    const bits = /^\w*bytes\w*$/i.test(name);
    if (!bits && !/^(frames(Encoded|Sent|Decoded|Received)|(retransmittedP|p)ackets(Sent|Received))$/.test(name)) return [];
    return [
      {
        title: bits ? `[${name}_in_bits/s]` : `[${name}/s]`,
        read: (s, before, seconds) => {
          const d = change(name, s, before);
          return d !== null && seconds > 0 ? (d * (bits ? 8 : 1)) / seconds : null;
        },
        format: plain(''),
        minTop: 1,
      },
    ];
  });
  const averages = AVERAGES.filter(([a, b]) => a in raw && b in raw).map(
    ([a, b, unit, scale]): Kind => ({
      title: `[${a}/${b}${unit && `_in_${unit}`}]`,
      read: (s, before) => {
        const part = change(a, s, before);
        const whole = change(b, s, before);
        return part !== null && whole ? (part / whole) * scale : null;
      },
      format: plain(unit && ` ${unit}`),
      minTop: 1,
    }),
  );
  return [...base, ...perSecond, ...averages];
}

export function AllGraphs({ history, stream, marker }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const [hideZero, setHideZero] = useState(false);
  const { times, graphs } = useMemo(() => {
    const points = history.map((s) => ({ at: s.at, stream: s.streams.find((x) => x.key === stream.key) }));
    return {
      times: points.map((p) => p.at),
      graphs: allKinds(stream.raw).map((kind) => ({
        kind,
        values: points.map((p, i): Metric => {
          const before = points[i - 1];
          return p.stream ? kind.read(p.stream, before?.stream, before ? (p.at - before.at) / 1000 : 0) : null;
        }),
      })),
    };
  }, [history, stream]);
  if (graphs.length === 0) return null;
  const shown = hideZero ? graphs.filter((g) => g.values.some((v) => isValue(v) && v !== 0)) : graphs;
  return (
    <div className="all-graphs">
      <div className="title">
        <strong>All graphs ({shown.length})</strong>
        <label>
          <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} /> Hide graphs that are always zero
        </label>
      </div>
      <div className="graphs">
        {shown.map((g) => (
          <Graph key={g.kind.title} kind={g.kind} times={times} values={g.values} hover={hover !== null && hover < times.length ? hover : null} onHover={setHover} marker={marker} />
        ))}
      </div>
    </div>
  );
}

function Graph({ kind, times, values, hover, onHover, marker }: { kind: Kind; times: number[]; values: Metric[]; hover: number | null; onHover: (i: number | null) => void; marker: number | undefined }) {
  const known = values.filter(isValue);
  const latest = values.findLast(isValue);
  if (known.length === 0) {
    return (
      <figure className="graph">
        <figcaption>{kind.title}</figcaption>
        <p className="muted">{values.at(-1) === 'unsupported' ? 'This browser does not report this value.' : 'Waiting for data.'}</p>
      </figure>
    );
  }

  const start = times[0]!;
  const end = times.at(-1)!;
  const span = Math.max(1000, end - start);
  const peak = Math.max(...known);
  const lowest = Math.min(...known);
  const bottom = kind.total ? lowest : 0;
  const top = kind.total ? Math.max(lowest + kind.minTop, peak) : niceTop(Math.max(kind.minTop, peak));
  const x = (at: number) => ((at - start) / span) * 100;
  const y = (v: number) => 100 - ((v - bottom) / (top - bottom)) * 100;

  // Break the line where data is missing, for example while collection was paused.
  const maxGap = Math.max(10_000, span / 50);
  let path = '';
  let previous: number | null = null;
  values.forEach((v, i) => {
    const at = times[i]!;
    if (!isValue(v)) {
      previous = null;
      return;
    }
    const joined = previous !== null && at - previous <= maxGap;
    path += `${joined ? 'L' : 'M'}${x(at).toFixed(3)} ${y(v).toFixed(2)}${joined ? '' : 'h0'}`;
    previous = at;
  });

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = start + ((e.clientX - box.left) / box.width) * span;
    let best = 0;
    times.forEach((t, i) => {
      if (Math.abs(t - at) < Math.abs(times[best]! - at)) best = i;
    });
    onHover(best);
  };
  const keys = (e: KeyboardEvent) => {
    const move = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!move) return;
    e.preventDefault();
    onHover(Math.min(times.length - 1, Math.max(0, (hover ?? times.length - 1) + move)));
  };

  const hoverAt = hover === null ? null : times[hover]!;
  const hoverValue = hover === null ? null : (values[hover] ?? null);
  const average = known.reduce((a, b) => a + b, 0) / known.length;
  const note = kind.total ? `+${kind.format(peak - lowest)} in this period` : `average ${kind.format(average)}, highest ${kind.format(peak)}`;
  return (
    <figure className="graph">
      <figcaption>
        {kind.title} <b>{kind.format(latest)}</b>
        <small>{note}</small>
      </figcaption>
      <div className="graph-body">
        {[top, (top + bottom) / 2, bottom].map((v) => (
          <span key={v} className="tick" style={{ top: `${y(v)}%` }}>
            {kind.format(v)}
          </span>
        ))}
        <div
          className="plot"
          tabIndex={0}
          role="img"
          aria-label={`${kind.title} for the last 10 minutes. Latest ${kind.format(latest)}, ${note}.${hoverAt === null ? '' : ` ${kind.format(hoverValue)} at ${clock(hoverAt)}.`}`}
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => onHover(null)}
          onBlur={() => onHover(null)}
          onKeyDown={keys}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[0, 50, 100].map((g) => (
              <path key={g} className="grid" d={`M0 ${g}H100`} />
            ))}
            <path className="line" d={path} />
          </svg>
          {marker !== undefined && <i className="cross marker" style={{ left: `${x(marker)}%` }} />}
          {hoverAt !== null && (
            <>
              <i className="cross" style={{ left: `${x(hoverAt)}%` }} />
              {isValue(hoverValue) && <i className="dot" style={{ left: `${x(hoverAt)}%`, top: `${y(hoverValue)}%` }} />}
              <span className={x(hoverAt) > 50 ? 'tip flip' : 'tip'} style={{ left: `${x(hoverAt)}%` }}>
                <b>{kind.format(hoverValue)}</b> {clock(hoverAt)}
              </span>
            </>
          )}
        </div>
      </div>
      <div className="times">
        <span>{clock(start)}</span>
        <span>{clock(end)}</span>
      </div>
    </figure>
  );
}
