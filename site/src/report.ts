import { evaluate, parseDescription, parseEvent, type Metric, type Route, type Snapshot, type Stream } from '@lens/shared';
import { browserFacts, detectBrowser } from './browser';
import { HISTORY, connectionState, type Connection } from './store';

const FORMAT = 'webrtc-lens-report';
const VERSION = 1;
const MAX_BYTES = 150_000_000;

export interface Report {
  createdAt: number;
  includesAddresses: boolean;
  browser: [string, string][];
  connection: Connection;
}

/* ---------- Hide addresses ---------- */

const HIDDEN = 'ip-hidden';

function hideInText(text: string): string {
  return text
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, HIDDEN)
    .replace(/\[[0-9a-f:.%]*:[0-9a-f:.%]*\]/gi, HIDDEN)
    .replace(/[^\s/]+/g, (word) => {
      // IPv6 has 2 to 7 colons. Certificate fingerprints have more and must stay.
      const colons = word.split(':').length - 1;
      return colons >= 2 && colons <= 7 && /^[0-9a-f:.]+$/i.test(word) ? HIDDEN : word;
    });
}

function hideAddresses<T>(value: T): T {
  if (typeof value === 'string') return hideInText(value) as T;
  if (Array.isArray(value)) return value.map(hideAddresses) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, hideAddresses(v)])) as T;
  return value;
}

/* ---------- Download ---------- */

export function downloadReport(connection: Connection, includesAddresses: boolean) {
  const state = connectionState(connection);
  const health = evaluate(connection.history, state);
  const now = new Date();
  const report = {
    format: FORMAT,
    version: VERSION,
    createdAt: now.getTime(),
    includesAddresses,
    // Readable summary for people who open the file as text.
    summary: { status: state, rating: health.level, problems: health.issues.map((i) => i.title) },
    browser: browserFacts(detectBrowser()),
    connection: includesAddresses ? connection : hideAddresses(connection),
  };
  const two = (n: number) => String(n).padStart(2, '0');
  const url = URL.createObjectURL(new Blob([JSON.stringify(report)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `webrtc-report-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/* ---------- Open: the file can come from anyone, so every field is checked ---------- */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string | null => (typeof v === 'string' ? v.slice(0, 300) : null);
const time = (v: unknown): number | null => (typeof v === 'number' && Math.abs(v) < 8.64e15 ? v : null);
const metric = (v: unknown): Metric => (typeof v === 'number' || v === 'unsupported' ? v : null);

const metrics = <K extends string>(o: Obj, keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, metric(o[k])])) as Record<K, Metric>;
const texts = <K extends string>(o: Obj, keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, text(o[k])])) as Record<K, string | null>;

function readRoute(o: Obj): Route {
  return {
    ...texts(o, ['localType', 'remoteType', 'protocol', 'localAddress', 'remoteAddress']),
    ...metrics(o, ['rttMs', 'availableOutKbps', 'sendKbps', 'recvKbps']),
  };
}

function readStream(o: unknown, index: number): Stream | null {
  if (!isObj(o) || (o.dir !== 'in' && o.dir !== 'out') || (o.kind !== 'audio' && o.kind !== 'video')) return null;
  return {
    key: text(o.key) ?? String(index),
    dir: o.dir,
    kind: o.kind,
    active: o.active !== false,
    raw: Object.fromEntries(
      Object.entries(isObj(o.raw) ? o.raw : {})
        .filter((e): e is [string, number] => typeof e[1] === 'number' && /^[a-z][\w.]{0,69}$/i.test(e[0]))
        .slice(0, 300),
    ),
    ...texts(o, ['rid', 'mid', 'trackId', 'codec', 'processor', 'limitation']),
    ...metrics(o, [
      'payloadType', 'rtxSsrc', 'kbps', 'lossPct', 'jitterMs', 'rttMs', 'width', 'height', 'fps', 'framesDroppedPerSec', 'freezes', 'bufferMs',
      'concealedPct', 'nackPerSec', 'ssrc', 'packets', 'packetsLost', 'megabytes', 'keyFrames', 'pictureRequests', 'audioLevel',
    ]),
  };
}

function readSnapshot(o: unknown): Snapshot | null {
  if (!isObj(o) || !isObj(o.route)) return null;
  const at = time(o.at);
  if (at === null) return null;
  return { at, route: readRoute(o.route), streams: list(o.streams).slice(0, 500).map(readStream).filter((s) => s !== null) };
}

/** Throws an Error with a message meant for the visitor. */
export async function openReport(file: File): Promise<Report> {
  if (file.size > MAX_BYTES) throw new Error('This file is too large to be a WebRTC Lens report.');
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('This file is not valid JSON. Only reports saved with “Download debug report” can be opened.');
  }
  if (!isObj(data) || data.format !== FORMAT) throw new Error('This JSON file is not a WebRTC Lens report. Only reports saved with “Download debug report” can be opened.');
  if (data.version !== VERSION) throw new Error('This report was made by a different version of WebRTC Lens and cannot be opened here.');
  const c = data.connection;
  if (!isObj(c) || !isObj(c.info)) throw new Error('This report is damaged or incomplete.');
  return {
    createdAt: time(data.createdAt) ?? Date.now(),
    includesAddresses: data.includesAddresses === true,
    browser: list(data.browser)
      .slice(0, 50)
      .filter((f): f is [string, string] => Array.isArray(f) && typeof f[0] === 'string' && typeof f[1] === 'string')
      .map(([k, v]) => [k, v]),
    connection: {
      info: {
        id: 'report',
        tabId: -1,
        site: text(c.info.site) ?? 'Unknown site',
        frameSite: text(c.info.frameSite),
        createdAt: time(c.info.createdAt) ?? 0,
      },
      events: list(c.events).slice(-100).map(parseEvent).filter((e) => e !== null),
      history: list(c.history).slice(-HISTORY).map(readSnapshot).filter((s) => s !== null),
      closedAt: time(c.closedAt),
      local: parseDescription(c.local),
      remote: parseDescription(c.remote),
    },
  };
}

/** The connection as it was at one saved sample. */
export function rewind(c: Connection, index: number): Connection {
  if (index >= c.history.length - 1) return c;
  const at = c.history[index]!.at;
  return { ...c, history: c.history.slice(0, index + 1), events: c.events.filter((e) => e.at <= at), closedAt: null };
}
