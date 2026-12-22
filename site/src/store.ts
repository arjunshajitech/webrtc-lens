import { EXT_SOURCE, PROTOCOL_VERSION, SITE_SOURCE, parseViewerMessage, type CallInfo, type Description, type PcEvent, type SiteMessage, type Snapshot, type ViewerMessage } from '@lens/shared';
import { useSyncExternalStore } from 'react';

/** Only the last 10 minutes are kept. */
const WINDOW_MS = 10 * 60_000;
/** Safety limit on samples for the same period. */
export const HISTORY = 1200;
const MAX_CLOSED = 30;

const addSample = (history: Snapshot[], sample: Snapshot): Snapshot[] =>
  [...history, sample].filter((s) => s.at > sample.at - WINDOW_MS).slice(-HISTORY);

export interface Connection {
  info: CallInfo;
  events: PcEvent[];
  history: Snapshot[];
  closedAt: number | null;
  local: Description | null;
  remote: Description | null;
}

export interface State {
  extension: 'checking' | 'missing' | 'outdated' | 'ready';
  version: string | null;
  paused: boolean;
  connections: Connection[];
  now: number;
}

let state: State = { extension: 'checking', version: null, paused: false, connections: [], now: Date.now() };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const useStore = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

const toExtension = (message: SiteMessage) => window.postMessage({ source: SITE_SOURCE, message }, location.origin);

const patchConnection = (id: string, change: (c: Connection) => Partial<Connection>) =>
  set({ connections: state.connections.map((c) => (c.info.id === id ? { ...c, ...change(c) } : c)) });

function receive(m: ViewerMessage) {
  switch (m.type) {
    case 'hello':
      if (m.protocol !== PROTOCOL_VERSION) return set({ extension: 'outdated', version: m.version });
      set({ extension: 'ready', version: m.version });
      return toExtension({ type: 'subscribe' });
    case 'status':
      return set({ paused: m.paused });
    case 'pc-added': {
      const old = state.connections.find((c) => c.info.id === m.call.id);
      if (old) return patchConnection(m.call.id, () => ({ info: m.call, events: m.events, closedAt: null }));
      const next = [...state.connections, { info: m.call, events: m.events, history: [], closedAt: null, local: null, remote: null }];
      const surplus = next.filter((c) => c.closedAt !== null).slice(0, -MAX_CLOSED);
      return set({ connections: next.filter((c) => !surplus.includes(c)) });
    }
    case 'pc-event':
      return patchConnection(m.id, (c) => ({ events: [...c.events, m.event].slice(-100) }));
    case 'stats':
      return patchConnection(m.id, (c) => ({ history: addSample(c.history, m.snapshot) }));
    case 'sdp':
      return patchConnection(m.id, () => ({ local: m.local, remote: m.remote }));
    case 'pc-closed':
      return patchConnection(m.id, () => ({ closedAt: m.at }));
  }
}

export function start() {
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.source !== EXT_SOURCE) return;
    const message = parseViewerMessage(e.data.message);
    if (message) receive(message);
  });
  toExtension({ type: 'hello' });
  setTimeout(() => state.extension === 'checking' && set({ extension: 'missing' }), 1200);
  setInterval(() => set({ now: Date.now() }), 2000);
}

export const clearEnded = () => set({ connections: state.connections.filter((c) => c.closedAt === null) });

/** Latest value of one kind of state event; "new" is the state before any change. */
export const lastState = (c: Connection, kind: 'ice' | 'gathering') =>
  c.closedAt !== null && kind === 'ice' ? 'closed' : (c.events.findLast((e) => e.kind === kind)?.detail ?? 'new');

/** Latest connection state. Falls back to the ICE state for older browsers. */
export function connectionState(c: Connection): string | null {
  if (c.closedAt !== null) return 'closed';
  const last = (kind: string) => c.events.findLast((e) => e.kind === kind)?.detail;
  const ice = last('ice');
  return last('connection') ?? (ice === 'completed' ? 'connected' : ice) ?? null;
}
