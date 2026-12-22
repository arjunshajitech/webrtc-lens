import type { Snapshot } from './stats';

export const PROTOCOL_VERSION = 5;
export const EXT_SOURCE = 'webrtc-lens-extension';
export const SITE_SOURCE = 'webrtc-lens-site';

/** DOM events between the page hook (main world) and our content script. */
export const HOOK_UP = 'webrtc-lens:up';
export const HOOK_DOWN = 'webrtc-lens:down';

export const LIMITS = {
  messageChars: 2_000_000,
  statsEntries: 1000,
  connectionsPerFrame: 100,
  eventsPerConnection: 100,
  eventsPerSecond: 50,
  minStatsGapMs: 500,
  stringChars: 120,
  sdpChars: 300_000,
} as const;

export interface PcEvent {
  at: number;
  kind: string;
  detail: string;
}

export interface Description {
  type: 'offer' | 'answer' | 'pranswer';
  sdp: string;
}

export interface CallInfo {
  id: string;
  tabId: number;
  /** Origin of the tab, never the full URL. */
  site: string;
  /** Origin of the frame that owns the connection, when different. */
  frameSite: string | null;
  createdAt: number;
}

export type HookMessage =
  | { t: 'pc-added'; id: number; createdAt: number; events: PcEvent[] }
  | { t: 'pc-event'; id: number; event: PcEvent }
  | { t: 'stats'; id: number; at: number; entries: RawStat[] }
  | { t: 'sdp'; id: number; local: Description | null; remote: Description | null }
  | { t: 'pc-closed'; id: number; at: number };

export type HookCommand = { t: 'announce' } | { t: 'poll'; on: boolean };

/** Content script -> background. */
export type FrameMessage =
  | { type: 'pc-added'; id: string; createdAt: number; events: PcEvent[] }
  | { type: 'pc-event'; id: string; event: PcEvent }
  | { type: 'stats'; id: string; snapshot: Snapshot }
  | { type: 'sdp'; id: string; local: Description | null; remote: Description | null }
  | { type: 'pc-closed'; id: string; at: number };

/** Background -> dashboard and popup. */
export type ViewerMessage =
  | { type: 'hello'; protocol: number; version: string }
  | { type: 'status'; paused: boolean }
  | { type: 'pc-added'; call: CallInfo; events: PcEvent[] }
  | { type: 'pc-event'; id: string; event: PcEvent }
  | { type: 'stats'; id: string; snapshot: Snapshot }
  | { type: 'sdp'; id: string; local: Description | null; remote: Description | null }
  | { type: 'pc-closed'; id: string; at: number };

export type SiteMessage = { type: 'hello' } | { type: 'subscribe' } | { type: 'unsubscribe' };

export type RawStat = Record<string, string | number | boolean> & { id: string; type: string };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const clip = (v: unknown) => String(v).slice(0, LIMITS.stringChars);

export function parseEvent(v: unknown): PcEvent | null {
  if (!isObj(v) || !isNum(v.at) || typeof v.kind !== 'string' || typeof v.detail !== 'string') return null;
  return { at: v.at, kind: clip(v.kind), detail: clip(v.detail) };
}

function cleanEvents(v: unknown): PcEvent[] {
  if (!Array.isArray(v)) return [];
  return v.slice(-LIMITS.eventsPerConnection).map(parseEvent).filter((e) => e !== null);
}

/** Keeps the offer/answer readable but removes the secrets that protect the call. */
export function parseDescription(v: unknown): Description | null {
  if (!isObj(v) || typeof v.sdp !== 'string') return null;
  if (v.type !== 'offer' && v.type !== 'answer' && v.type !== 'pranswer') return null;
  const sdp = v.sdp
    .slice(0, LIMITS.sdpChars)
    .replace(/^a=ice-pwd:.*$/gm, 'a=ice-pwd:(hidden)')
    .replace(/^a=crypto:.*$/gm, 'a=crypto:(hidden)');
  return { type: v.type, sdp };
}

function cleanStat(v: unknown): RawStat | null {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.type !== 'string') return null;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(v)) {
    if (typeof val === 'string') out[key] = clip(val);
    else if (isNum(val) || typeof val === 'boolean') out[key] = val;
  }
  return out as RawStat;
}

/** The call page can forge these messages, so nothing is trusted until it passes here. */
export function parseHookMessage(json: unknown): HookMessage | null {
  if (typeof json !== 'string' || json.length > LIMITS.messageChars) return null;
  let m: unknown;
  try {
    m = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObj(m) || !isId(m.id)) return null;
  const id = m.id;
  switch (m.t) {
    case 'pc-added':
      return isNum(m.createdAt) ? { t: 'pc-added', id, createdAt: m.createdAt, events: cleanEvents(m.events) } : null;
    case 'pc-event': {
      const event = parseEvent(m.event);
      return event && { t: 'pc-event', id, event };
    }
    case 'stats': {
      if (!isNum(m.at) || !Array.isArray(m.entries)) return null;
      const entries = m.entries.slice(0, LIMITS.statsEntries).map(cleanStat).filter((e) => e !== null);
      return { t: 'stats', id, at: m.at, entries };
    }
    case 'sdp':
      return { t: 'sdp', id, local: parseDescription(m.local), remote: parseDescription(m.remote) };
    case 'pc-closed':
      return isNum(m.at) ? { t: 'pc-closed', id, at: m.at } : null;
    default:
      return null;
  }
}

/** Shape check for messages arriving at the dashboard. */
export function parseViewerMessage(m: unknown): ViewerMessage | null {
  if (!isObj(m)) return null;
  switch (m.type) {
    case 'hello':
      return isNum(m.protocol) && typeof m.version === 'string' ? (m as ViewerMessage) : null;
    case 'status':
      return typeof m.paused === 'boolean' ? (m as ViewerMessage) : null;
    case 'pc-added':
      return isObj(m.call) && typeof m.call.id === 'string' && typeof m.call.site === 'string' && isNum(m.call.tabId) && Array.isArray(m.events)
        ? (m as ViewerMessage)
        : null;
    case 'pc-event':
      return typeof m.id === 'string' && parseEvent(m.event) ? (m as ViewerMessage) : null;
    case 'stats':
      return typeof m.id === 'string' && isObj(m.snapshot) && isNum(m.snapshot.at) && isObj(m.snapshot.route) && Array.isArray(m.snapshot.streams)
        ? (m as ViewerMessage)
        : null;
    case 'sdp':
      return typeof m.id === 'string' && [m.local, m.remote].every((d) => d === null || parseDescription(d)) ? (m as ViewerMessage) : null;
    case 'pc-closed':
      return typeof m.id === 'string' && isNum(m.at) ? (m as ViewerMessage) : null;
    default:
      return null;
  }
}
