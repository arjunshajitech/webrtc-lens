import { isValue, type Metric, type Snapshot, type Stream } from './stats';

export type Level = 'good' | 'fair' | 'poor' | 'waiting';
export interface Issue {
  severity: 'info' | 'fair' | 'poor';
  title: string;
  help: string;
}
export interface Health {
  level: Level;
  issues: Issue[];
}

/** Every limit used to judge a call. [fair, poor] */
export const THRESHOLDS = {
  lossPct: [2, 5],
  rttMs: [200, 400],
  jitterMs: [30, 60],
  /** Video below these frame rates. */
  fps: [15, 8],
  concealedPct: [3, 10],
  /** Streams below this bitrate are treated as muted or paused. */
  idleKbps: 10,
  /** Samples averaged so that a one-second spike does not change the verdict. */
  window: 5,
} as const;

const average = (values: (Metric | undefined)[]): number | null => {
  const known = values.filter(isValue);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
};
const above = (v: number | null, [fair, poor]: readonly [number, number]) =>
  v === null || v < fair ? null : v >= poor ? 'poor' : 'fair';

export function evaluate(history: Snapshot[], connectionState: string | null): Health {
  const issues: Issue[] = [];
  const add = (severity: Issue['severity'] | null, title: string, help: string) => {
    if (severity && !issues.some((i) => i.title === title)) issues.push({ severity, title, help });
  };

  if (connectionState === 'failed') {
    add('poor', 'The connection failed', 'The two sides could not reach each other. A firewall may be blocking the call, or a TURN server may be missing.');
  } else if (connectionState === 'disconnected') {
    add('poor', 'The connection was interrupted', 'No reply from the other side right now. Check the network; the call may recover by itself.');
  }

  const recent = history.slice(-THRESHOLDS.window);
  const latest = recent.at(-1);
  if (!latest) return { level: issues.length ? 'poor' : 'waiting', issues };

  const rtt = average(recent.map((s) => s.route.rttMs));
  add(above(rtt, THRESHOLDS.rttMs), `High delay (${Math.round(rtt ?? 0)} ms)`, 'People may talk over each other. A VPN, a weak connection or a distant server can cause this.');

  for (const stream of latest.streams) {
    if (!stream.active) continue;
    const mean = (field: 'lossPct' | 'jitterMs' | 'fps' | 'kbps' | 'concealedPct') =>
      average(recent.map((s) => s.streams.find((x: Stream) => x.key === stream.key)?.[field]));
    const kbps = mean('kbps');
    if (stream.kind === 'video' && (kbps === null || kbps < THRESHOLDS.idleKbps)) continue;

    const side = stream.dir === 'out' ? 'upload' : 'download';
    const loss = mean('lossPct');
    add(
      above(loss, THRESHOLDS.lossPct),
      `Your ${side} is losing ${(loss ?? 0).toFixed(1)}% of ${stream.kind} packets`,
      stream.dir === 'out' ? 'Others may see or hear you break up. Try moving closer to the Wi-Fi router or using a cable.' : 'You may see or hear others break up. The problem can be on your network or theirs.',
    );
    const jitter = mean('jitterMs');
    add(above(jitter, THRESHOLDS.jitterMs), `Unsteady ${side} (${Math.round(jitter ?? 0)} ms jitter)`, 'Packets arrive at uneven times, often because the network is busy.');
    add(above(mean('concealedPct'), THRESHOLDS.concealedPct), 'Incoming audio has gaps', 'The browser is filling in missing sound, which can sound robotic.');

    if (stream.kind === 'video') {
      const fps = mean('fps');
      const [fair, poor] = THRESHOLDS.fps;
      add(
        fps === null || fps >= fair ? null : fps < poor ? 'fair' : 'info',
        `Low frame rate on ${stream.dir === 'out' ? 'outgoing' : 'incoming'} video (${Math.round(fps ?? 0)} fps)`,
        'Motion may look choppy. This is normal for screen sharing.',
      );
      if (stream.limitation === 'cpu') add('fair', 'Your computer is limiting video quality', 'The processor is too busy. Close other apps or tabs, or turn off background effects.');
      if (stream.limitation === 'bandwidth') add('fair', 'Your network is limiting video quality', 'There is not enough upload speed for the full video quality.');
    }
  }

  if (latest.route.localType === 'relay' || latest.route.remoteType === 'relay') {
    add('info', 'The call goes through a relay server', 'This is normal on strict networks, but it can add some delay.');
  }

  const order = { poor: 0, fair: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  const connecting = connectionState !== null && connectionState !== 'connected' && !issues.some((i) => i.severity === 'poor');
  const worst = issues[0]?.severity;
  return { level: connecting ? 'waiting' : worst === 'poor' || worst === 'fair' ? worst : 'good', issues };
}
