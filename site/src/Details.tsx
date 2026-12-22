import { evaluate, isValue, type Metric, type Snapshot, type Stream } from '@lens/shared';
import { useState } from 'react';
import { Badge, Issues } from './App';
import { clock, duration, rate, routeName, show, siteName } from './format';
import { downloadReport } from './report';
import { AllGraphs } from './Graph';
import { mediaIds, type MediaIds } from './sdp';
import { connectionState, lastState, type Connection } from './store';

/** fullHistory is set for saved reports, where connection may be rewound to an earlier moment. */
export function Details({ connection, onBack, fullHistory }: { connection: Connection; onBack?: () => void; fullHistory?: Snapshot[] }) {
  const { info, history } = connection;
  const state = connectionState(connection);
  const health = evaluate(history, state);
  const latest = history.at(-1);
  const pair = latest?.route.localAddress && `${latest.route.localAddress} → ${latest.route.remoteAddress ?? 'unknown'}`;

  return (
    <>
      {onBack && (
        <button className="link" type="button" onClick={onBack}>
          ← All sessions
        </button>
      )}
      <header className="title">
        <h2>{siteName(info.site)}</h2>
        <Badge level={health.level} ended={connection.closedAt !== null} />
      </header>
      <p className="muted">
        Started {clock(info.createdAt)}, {duration((connection.closedAt ?? latest?.at ?? Date.now()) - info.createdAt)}
        {info.frameSite && <> · embedded from {siteName(info.frameSite)}</>}
      </p>

      {onBack && <Download connection={connection} />}

      <section className="panel">
        {connection.closedAt !== null && <p className="muted">This call has ended. These are its last values.</p>}
        <Issues issues={health.issues} waiting={connection.closedAt === null && health.level === 'waiting'} />
      </section>

      <section className="panel">
        <h3>Connection status</h3>
        <Facts
          facts={[
            ['Connection', state ?? 'new'],
            ['ICE connection', [lastState(connection, 'ice'), pair].filter(Boolean).join(' · ')],
            ['ICE gathering', lastState(connection, 'gathering')],
          ]}
        />
      </section>

      <Descriptions connection={connection} />
      {latest && <Streams snapshot={latest} connection={connection} fullHistory={fullHistory} />}
      {latest && <RoutePanel snapshot={latest} />}

    </>
  );
}

const size = (s: Stream): string => {
  if (s.kind === 'audio') return '';
  const both: Metric = isValue(s.width) && isValue(s.height) ? s.width : s.width === 'unsupported' ? 'unsupported' : null;
  return isValue(both) ? `${s.width}×${s.height}` : show(both, '');
};

function streamFacts(s: Stream, ids: MediaIds): [string, string][] {
  const out = s.dir === 'out';
  const video = s.kind === 'video';
  const facts: [string, string][] = [
    ['Stream ID', ids.streamIds.join(', ') || 'Not set'],
    ['Track ID', s.trackId ?? ids.trackId ?? 'Not reported'],
    ['Media ID (MID)', s.mid ?? 'Not reported'],
    ...(s.rid ? ([['Layer ID (RID)', s.rid]] as [string, string][]) : []),
    ['SSRC', show(s.ssrc, '')],
    ['Resend SSRC (RTX)', show(s.rtxSsrc, '')],
    ['Payload type', show(s.payloadType, '')],
    ['Codec', s.codec ?? '–'],
    ['Speed', rate(s.kbps)],
    ['Packet loss', show(s.lossPct, '%', 1)],
    ['Jitter', show(s.jitterMs, ' ms', 1)],
  ];
  if (out) facts.push(['Round trip delay', show(s.rttMs, ' ms')]);
  if (video) {
    facts.push(['Resolution', size(s)], ['Frame rate', show(s.fps, ' fps')], ['Key frames', show(s.keyFrames, '')], ['Picture refresh requests (PLI)', show(s.pictureRequests, '')]);
    if (out) facts.push(['Quality limited by', s.limitation === 'none' ? 'Nothing' : (s.limitation ?? 'Not reported')]);
    else facts.push(['Dropped frames', show(s.framesDroppedPerSec, ' per second', 1)], ['Freezes', show(s.freezes, '')]);
    facts.push([out ? 'Encoder' : 'Decoder', s.processor ?? 'Not reported']);
  } else if (!out) {
    facts.push(['Volume', show(s.audioLevel, '%')], ['Filled-in audio', show(s.concealedPct, '%', 1)]);
  }
  if (!out) facts.push(['Jitter buffer', show(s.bufferMs, ' ms')]);
  facts.push(
    ['Resend requests (NACK)', show(s.nackPerSec, ' per second', 1)],
    [out ? 'Packets sent' : 'Packets received', show(s.packets, '')],
    ['Packets lost', show(s.packetsLost, '')],
    ['Data total', show(s.megabytes, ' MB', 1)],
  );
  return facts;
}

function Streams({ snapshot, connection, fullHistory }: { snapshot: Snapshot; connection: Connection; fullHistory: Snapshot[] | undefined }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="panel">
      <h3>Audio and video</h3>
      {snapshot.streams.length === 0 ? (
        <p className="muted">No audio or video on this connection. It may carry data only.</p>
      ) : (
        <>
          <p className="muted">Click a stream to see all its values and graphs for the last 10 minutes.</p>
          <ul className="streams">
            {snapshot.streams.map((s) => (
              <li key={s.key}>
                <button type="button" aria-expanded={open === s.key} onClick={() => setOpen(open === s.key ? null : s.key)}>
                  <strong>
                    {s.dir === 'out' ? 'Sent' : 'Received'} {s.kind}
                    {s.rid && ` (${s.rid})`}
                    {!s.active && ' – off'}
                  </strong>
                  <span>{[s.codec, rate(s.kbps), s.kind === 'video' && size(s), s.kind === 'video' && show(s.fps, ' fps')].filter(Boolean).join(' · ')}</span>
                </button>
                {open === s.key && <Facts facts={streamFacts(s, mediaIds((s.dir === 'out' ? connection.local : connection.remote)?.sdp, s))} />}
                {open === s.key && <AllGraphs history={fullHistory ?? connection.history} stream={s} marker={fullHistory && snapshot.at} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Download({ connection }: { connection: Connection }) {
  const [addresses, setAddresses] = useState(false);
  return (
    <div className="download">
      <button type="button" className="primary" onClick={() => downloadReport(connection, addresses)}>
        Download debug report
      </button>
      <label>
        <input type="checkbox" checked={addresses} onChange={(e) => setAddresses(e.target.checked)} /> Include IP addresses
      </label>
    </div>
  );
}

function Descriptions({ connection }: { connection: Connection }) {
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const sides = [
    { from: 'your side', d: connection.local },
    { from: 'the other side', d: connection.remote },
  ];
  const find = (offer: boolean) => sides.find((s) => s.d && (s.d.type === 'offer') === offer);
  const copy = async (name: string, sdp: string) => {
    try {
      await navigator.clipboard.writeText(sdp);
      setCopied(name);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* the browser blocked copying; the text can still be selected */
    }
  };
  return (
    <section className="panel">
      <h3>Offer and answer</h3>
      <ul className="streams">
        {[{ name: 'Offer', item: find(true) }, { name: 'Answer', item: find(false) }].map(({ name, item }) => (
          <li key={name}>
            <button type="button" disabled={!item} aria-expanded={open === name} onClick={() => setOpen(open === name ? null : name)}>
              <strong>{name}</strong>
              <span>{item ? `from ${item.from}` : 'not available yet'}</span>
            </button>
            {open === name && item?.d && (
              <>
                <button type="button" className="copy" onClick={() => void copy(name, item.d!.sdp)}>
                  {copied === name ? 'Copied' : 'Copy'}
                </button>
                <pre>{item.d.sdp}</pre>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoutePanel({ snapshot: { route } }: { snapshot: Snapshot }) {
  const facts: [string, string][] = [
    ['Your side', `${routeName(route.localType)}, ${route.localAddress ?? 'address unknown'}`],
    ['Other side', `${routeName(route.remoteType)}, ${route.remoteAddress ?? 'address unknown'}`],
    ['Protocol', route.protocol?.toUpperCase() ?? '–'],
    ['Estimated upload capacity', rate(route.availableOutKbps)],
  ];
  return (
    <section className="panel">
      <h3>Network route</h3>
      <Facts facts={facts} />
    </section>
  );
}

export function Facts({ facts }: { facts: [string, string][] }) {
  return (
    <dl className="facts">
      {facts.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
