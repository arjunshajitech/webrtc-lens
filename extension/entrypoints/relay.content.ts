import { HOOK_DOWN, HOOK_UP, LIMITS, StatsNormalizer, parseHookMessage, type FrameMessage, type HookCommand } from '@lens/shared';

/** Checks and simplifies what the page hook reports, then passes it to the background. */
export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_start',
  allFrames: true,
  matchAboutBlank: true,
  matchOriginAsFallback: true,
  main() {
    // After an extension reload a fresh copy of this script is added to open tabs.
    // The newest copy takes over and the older one stops.
    const STARTED = 'webrtc-lens:relay-started';
    const stopped = new AbortController();
    document.dispatchEvent(new CustomEvent(STARTED));
    document.addEventListener(
      STARTED,
      () => {
        stopped.abort();
        try {
          port?.disconnect();
        } catch {
          /* already disconnected */
        }
        port = null;
      },
      { signal: stopped.signal },
    );

    const frame = crypto.randomUUID();
    const connections = new Map<number, { normalizer: StatsNormalizer; lastStats: number }>();
    let port: ReturnType<typeof browser.runtime.connect> | null = null;
    let eventWindow = 0;
    let eventCount = 0;

    const command = (c: HookCommand) => document.dispatchEvent(new CustomEvent(HOOK_DOWN, { detail: JSON.stringify(c) }));

    /** Connects only when this frame has a call, so ordinary pages cost nothing. */
    const connect = () => {
      if (port || stopped.signal.aborted) return;
      try {
        const opened = browser.runtime.connect({ name: 'call' });
        port = opened;
        opened.onMessage.addListener((m: { type: string; on?: boolean }) => {
          if (m.type === 'poll') command({ t: 'poll', on: m.on === true });
        });
        opened.onDisconnect.addListener(() => {
          // The background was suspended or the extension was reloaded.
          // It sends "wake" when a viewer needs data again.
          if (port === opened) port = null;
          command({ t: 'poll', on: false });
        });
        command({ t: 'announce' });
      } catch {
        port = null;
      }
    };

    const send = (message: FrameMessage) => {
      try {
        port?.postMessage(message);
      } catch {
        port = null;
      }
    };

    document.addEventListener(HOOK_UP, (e) => {
      const m = parseHookMessage((e as CustomEvent).detail);
      if (!m) return;
      const id = `${frame}:${m.id}`;

      if (m.t === 'pc-added') {
        if (!connections.has(m.id)) {
          if (connections.size >= LIMITS.connectionsPerFrame) return;
          connections.set(m.id, { normalizer: new StatsNormalizer(), lastStats: 0 });
        }
        // connect() announces every connection, including this one.
        if (!port) connect();
        else send({ type: 'pc-added', id, createdAt: m.createdAt, events: m.events });
        return;
      }

      const connection = connections.get(m.id);
      if (!connection) return;

      if (m.t === 'pc-event') {
        const now = Date.now();
        if (now - eventWindow > 1000) {
          eventWindow = now;
          eventCount = 0;
        }
        if (++eventCount <= LIMITS.eventsPerSecond) send({ type: 'pc-event', id, event: m.event });
      } else if (m.t === 'stats') {
        const now = Date.now();
        if (now - connection.lastStats < LIMITS.minStatsGapMs) return;
        connection.lastStats = now;
        send({ type: 'stats', id, snapshot: connection.normalizer.next(m.entries, m.at) });
      } else if (m.t === 'sdp') {
        send({ type: 'sdp', id, local: m.local, remote: m.remote });
      } else {
        connections.delete(m.id);
        send({ type: 'pc-closed', id, at: m.at });
      }
    }, { signal: stopped.signal });

    browser.runtime.onMessage.addListener((m: { type?: string }, _sender, sendResponse) => {
      if (m?.type !== 'wake' || stopped.signal.aborted) return;
      sendResponse(true); // tells the background that this tab does not need a fresh copy
      if (connections.size > 0) connect();
    });

    // Covers connections created before this script was ready.
    command({ t: 'announce' });
  },
});
