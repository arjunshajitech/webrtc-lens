import type { RawStat } from './protocol';

/** number = value, null = not known yet, 'unsupported' = this browser does not report it. */
export type Metric = number | null | 'unsupported';
const U = 'unsupported' as const;

export const isValue = (m: Metric | undefined): m is number => typeof m === 'number';

export interface Route {
  localType: string | null;
  remoteType: string | null;
  protocol: string | null;
  localAddress: string | null;
  remoteAddress: string | null;
  rttMs: Metric;
  availableOutKbps: Metric;
  sendKbps: Metric;
  recvKbps: Metric;
}

export interface Stream {
  key: string;
  dir: 'in' | 'out';
  kind: 'audio' | 'video';
  rid: string | null;
  mid: string | null;
  trackId: string | null;
  payloadType: Metric;
  rtxSsrc: Metric;
  codec: string | null;
  active: boolean;
  kbps: Metric;
  lossPct: Metric;
  jitterMs: Metric;
  rttMs: Metric;
  width: Metric;
  height: Metric;
  fps: Metric;
  framesDroppedPerSec: Metric;
  freezes: Metric;
  bufferMs: Metric;
  concealedPct: Metric;
  nackPerSec: Metric;
  ssrc: Metric;
  /** Totals since the stream started. */
  packets: Metric;
  packetsLost: Metric;
  megabytes: Metric;
  keyFrames: Metric;
  /** Times the receiver asked for a fresh full picture (PLI). */
  pictureRequests: Metric;
  /** 0 to 100. */
  audioLevel: Metric;
  /** Encoder or decoder in use. */
  processor: string | null;
  /** Why the browser lowered outgoing video quality: none, cpu, bandwidth, other. */
  limitation: string | null;
  /** Every number the browser reports for this stream, under its original name. */
  raw: Record<string, number>;
}

export interface Snapshot {
  at: number;
  route: Route;
  streams: Stream[];
}

type Ref = (e: RawStat | undefined, field: string) => RawStat | undefined;
type Step = { d: number; s: number } | null | typeof U;

const num = (e: RawStat | undefined, field: string, scale = 1): Metric => {
  const v = e?.[field];
  return typeof v === 'number' ? v * scale : U;
};
const str = (e: RawStat | undefined, field: string): string | null => {
  const v = e?.[field];
  return typeof v === 'string' && v !== '' ? v : null;
};
const firstOf = (...ms: Metric[]): Metric => ms.find(isValue) ?? ms.find((m) => m === null) ?? U;

const perSec = (step: Step, scale = 1): Metric => (step === null || step === U ? step : (step.d / step.s) * scale);

const share = (part: Step, rest: Step, scale: number, restIsTotal: boolean): Metric => {
  if (part === U || rest === U) return U;
  if (part === null || rest === null) return null;
  const total = restIsTotal ? rest.d : part.d + rest.d;
  return total > 0 ? (part.d / total) * scale : null;
};

/** Converts getStats() output to one shape for every browser. Use one instance per connection. */
export class StatsNormalizer {
  private counters = new Map<string, { v: number; ts: number; last: Step }>();

  private step(e: RawStat, field: string, at: number, mayShrink = false): Step {
    const v = e[field];
    if (typeof v !== 'number') return U;
    const ts = typeof e.timestamp === 'number' ? e.timestamp : at;
    const key = `${e.id}|${field}`;
    const prev = this.counters.get(key);
    // Browsers may return the same cached report twice; keep the last known rate.
    if (prev && ts <= prev.ts) return prev.last;
    let last: Step = null;
    if (prev && (v >= prev.v || mayShrink)) last = { d: Math.max(0, v - prev.v), s: (ts - prev.ts) / 1000 };
    this.counters.set(key, { v, ts, last });
    return last;
  }

  next(entries: RawStat[], at: number): Snapshot {
    const byId = new Map(entries.map((e) => [e.id, e]));
    const ref = (e: RawStat | undefined, field: string) => {
      const id = e?.[field];
      return typeof id === 'string' ? byId.get(id) : undefined;
    };

    const streams: Stream[] = [];
    for (const e of entries) {
      if (e.type !== 'inbound-rtp' && e.type !== 'outbound-rtp') continue;
      const kind = e.kind ?? e.mediaType;
      if (kind !== 'audio' && kind !== 'video') continue;
      streams.push(
        e.type === 'inbound-rtp' ? this.inbound(e, kind, ref(e, 'codecId'), at) : this.outbound(e, kind, ref(e, 'codecId'), ref(e, 'mediaSourceId'), entries, at),
      );
    }

    // Forget counters of streams that no longer exist.
    for (const key of this.counters.keys()) {
      if (!byId.has(key.slice(0, key.lastIndexOf('|')))) this.counters.delete(key);
    }

    const pair = selectedPair(entries, ref);
    return { at, route: this.route(pair, ref, streams, at), streams };
  }

  private inbound(e: RawStat, kind: 'audio' | 'video', codec: RawStat | undefined, at: number): Stream {
    const video = kind === 'video';
    const lost = this.step(e, 'packetsLost', at, true);
    const received = this.step(e, 'packetsReceived', at);
    const buffered = this.step(e, 'jitterBufferDelay', at);
    const emitted = this.step(e, 'jitterBufferEmittedCount', at);
    return {
      key: e.id,
      dir: 'in',
      kind,
      rid: null,
      mid: str(e, 'mid'),
      trackId: str(e, 'trackIdentifier'),
      payloadType: num(codec, 'payloadType'),
      rtxSsrc: num(e, 'rtxSsrc'),
      codec: codecName(codec),
      active: true,
      kbps: perSec(this.step(e, 'bytesReceived', at), 8 / 1000),
      lossPct: share(lost, received, 100, false),
      jitterMs: num(e, 'jitter', 1000),
      rttMs: U,
      width: num(e, 'frameWidth'),
      height: num(e, 'frameHeight'),
      fps: video ? firstOf(num(e, 'framesPerSecond'), perSec(this.step(e, 'framesDecoded', at))) : U,
      framesDroppedPerSec: perSec(this.step(e, 'framesDropped', at)),
      freezes: num(e, 'freezeCount'),
      bufferMs: share(buffered, emitted, 1000, true),
      concealedPct: share(this.step(e, 'concealedSamples', at), this.step(e, 'totalSamplesReceived', at), 100, true),
      nackPerSec: perSec(this.step(e, 'nackCount', at)),
      ssrc: num(e, 'ssrc'),
      packets: num(e, 'packetsReceived'),
      packetsLost: num(e, 'packetsLost'),
      megabytes: num(e, 'bytesReceived', 1e-6),
      keyFrames: num(e, 'keyFramesDecoded'),
      pictureRequests: num(e, 'pliCount'),
      audioLevel: num(e, 'audioLevel', 100),
      processor: str(e, 'decoderImplementation'),
      limitation: null,
      raw: rawNumbers(['', e]),
    };
  }

  private outbound(e: RawStat, kind: 'audio' | 'video', codec: RawStat | undefined, source: RawStat | undefined, entries: RawStat[], at: number): Stream {
    const video = kind === 'video';
    // The other side's reception report for this stream.
    const remote = entries.find((r) => r.type === 'remote-inbound-rtp' && (r.localId === e.id || (r.ssrc !== undefined && r.ssrc === e.ssrc)));
    // No report yet is "waiting"; a report without the field is "unsupported".
    const fromRemote = (field: string, scale: number): Metric => (remote ? num(remote, field, scale) : null);
    return {
      key: e.id,
      dir: 'out',
      kind,
      rid: str(e, 'rid'),
      mid: str(e, 'mid'),
      trackId: str(source, 'trackIdentifier'),
      payloadType: num(codec, 'payloadType'),
      rtxSsrc: num(e, 'rtxSsrc'),
      codec: codecName(codec),
      active: e.active !== false,
      kbps: perSec(this.step(e, 'bytesSent', at), 8 / 1000),
      lossPct: fromRemote('fractionLost', 100),
      jitterMs: fromRemote('jitter', 1000),
      rttMs: fromRemote('roundTripTime', 1000),
      width: num(e, 'frameWidth'),
      height: num(e, 'frameHeight'),
      fps: video ? firstOf(num(e, 'framesPerSecond'), perSec(this.step(e, 'framesEncoded', at))) : U,
      framesDroppedPerSec: U,
      freezes: U,
      bufferMs: U,
      concealedPct: U,
      nackPerSec: perSec(this.step(e, 'nackCount', at)),
      ssrc: num(e, 'ssrc'),
      packets: num(e, 'packetsSent'),
      packetsLost: fromRemote('packetsLost', 1),
      megabytes: num(e, 'bytesSent', 1e-6),
      keyFrames: num(e, 'keyFramesEncoded'),
      pictureRequests: num(e, 'pliCount'),
      audioLevel: U,
      processor: str(e, 'encoderImplementation'),
      limitation: str(e, 'qualityLimitationReason'),
      raw: rawNumbers(['', e], ['source.', source], ['remote.', remote]),
    };
  }

  private route(
    pair: RawStat | undefined,
    ref: Ref,
    streams: Stream[],
    at: number,
  ): Route {
    const local = ref(pair, 'localCandidateId');
    const remote = ref(pair, 'remoteCandidateId');
    const address = (c: RawStat | undefined) => (c ? fullAddress(c) : null);
    const total = (dir: 'in' | 'out'): Metric => {
      const mine = streams.filter((s) => s.dir === dir);
      const known = mine.map((s) => s.kbps).filter(isValue);
      return known.length ? known.reduce((a, b) => a + b, 0) : mine.length ? null : 0;
    };
    const missing: Metric = pair ? U : null;
    return {
      localType: str(local, 'candidateType'),
      remoteType: str(remote, 'candidateType'),
      protocol: str(local, 'relayProtocol') ?? str(local, 'protocol'),
      localAddress: address(local),
      remoteAddress: address(remote),
      rttMs: pair ? firstOf(num(pair, 'currentRoundTripTime', 1000), ...streams.map((s) => s.rttMs)) : missing,
      availableOutKbps: pair ? num(pair, 'availableOutgoingBitrate', 1 / 1000) : missing,
      sendKbps: firstOf(pair ? perSec(this.step(pair, 'bytesSent', at), 8 / 1000) : missing, total('out')),
      recvKbps: firstOf(pair ? perSec(this.step(pair, 'bytesReceived', at), 8 / 1000) : missing, total('in')),
    };
  }
}

function rawNumbers(...parts: [prefix: string, entry: RawStat | undefined][]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [prefix, entry] of parts) {
    for (const [name, value] of Object.entries(entry ?? {}).slice(0, 150)) {
      // IDs and clock times are numbers too, but a graph of them says nothing.
      if (typeof value === 'number' && /^[a-z]\w{0,59}$/i.test(name) && !/ssrc|timestamp/i.test(name)) out[prefix + name] = value;
    }
  }
  return out;
}

function selectedPair(entries: RawStat[], ref: Ref): RawStat | undefined {
  const transport = entries.find((e) => e.type === 'transport' && typeof e.selectedCandidatePairId === 'string');
  const pairs = entries.filter((e) => e.type === 'candidate-pair');
  return (
    ref(transport, 'selectedCandidatePairId') ??
    pairs.find((p) => p.selected === true) ??
    pairs.find((p) => p.nominated === true && p.state === 'succeeded')
  );
}

function fullAddress(c: RawStat): string {
  const ip = str(c, 'address') ?? str(c, 'ip');
  if (!ip) return 'not shared by the browser';
  if (typeof c.port !== 'number') return ip;
  return ip.includes(':') ? `[${ip}]:${c.port}` : `${ip}:${c.port}`;
}

function codecName(codec: RawStat | undefined): string | null {
  const mime = str(codec, 'mimeType');
  return mime ? (mime.split('/')[1] ?? mime) : null;
}

