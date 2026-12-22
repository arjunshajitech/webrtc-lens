import { HOOK_DOWN, HOOK_UP, LIMITS, type HookCommand, type HookMessage, type PcEvent } from '@lens/shared';

/**
 * Runs inside the page so it can see RTCPeerConnection objects.
 * Rule: nothing here may throw into, or change the behaviour of, the page's call.
 */
export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_start',
  world: 'MAIN',
  allFrames: true,
  matchAboutBlank: true,
  matchOriginAsFallback: true,
  main() {
    const Native = window.RTCPeerConnection;
    if (!Native) return;

    const WANTED = new Set(['inbound-rtp', 'outbound-rtp', 'remote-inbound-rtp', 'candidate-pair', 'local-candidate', 'remote-candidate', 'transport', 'codec', 'media-source']);
    const nativeClose = Native.prototype.close;
    const nativeGetStats = Native.prototype.getStats;
    const stringify = JSON.stringify;
    const every = window.setInterval.bind(window);
    const cancel = window.clearInterval.bind(window);

    interface Tracked {
      ref: WeakRef<RTCPeerConnection>;
      createdAt: number;
      events: PcEvent[];
      busy: boolean;
      /** Last offer/answer pair sent, to send it again only when it changes. */
      sdp: string;
    }
    const tracked = new Map<number, Tracked>();
    const ids = new WeakMap<RTCPeerConnection, number>();
    let nextId = 1;
    let timer: number | undefined;

    const send = (message: HookMessage) => {
      try {
        document.dispatchEvent(new CustomEvent(HOOK_UP, { detail: stringify(message) }));
      } catch {
        /* never disturb the page */
      }
    };

    const log = (id: number, kind: string, detail: string) => {
      const item = tracked.get(id);
      if (!item) return;
      const event = { at: Date.now(), kind, detail };
      item.events.push(event);
      if (item.events.length > LIMITS.eventsPerConnection) item.events.shift();
      send({ t: 'pc-event', id, event });
    };

    const closed = (id: number) => {
      if (tracked.delete(id)) send({ t: 'pc-closed', id, at: Date.now() });
    };

    const track = (pc: RTCPeerConnection) => {
      if (tracked.size >= LIMITS.connectionsPerFrame) return;
      const id = nextId++;
      const createdAt = Date.now();
      tracked.set(id, { ref: new WeakRef(pc), createdAt, events: [], busy: false, sdp: '' });
      ids.set(pc, id);
      send({ t: 'pc-added', id, createdAt, events: [] });

      const on = (name: string, kind: string, detail: (e: Event) => string) =>
        pc.addEventListener(name, (e) => {
          try {
            log(id, kind, detail(e));
          } catch {
            /* never disturb the page */
          }
        });
      on('connectionstatechange', 'connection', () => pc.connectionState);
      on('iceconnectionstatechange', 'ice', () => pc.iceConnectionState);
      on('icegatheringstatechange', 'gathering', () => pc.iceGatheringState);
      on('signalingstatechange', 'signaling', () => pc.signalingState);
      on('track', 'track', (e) => `incoming ${(e as RTCTrackEvent).track.kind}`);
      on('datachannel', 'data channel', () => 'opened by the other side');
      on('icecandidateerror', 'ICE error', (e) => `code ${(e as RTCPeerConnectionIceErrorEvent).errorCode}`);
    };

    const poll = () => {
      for (const [id, item] of tracked) {
        const pc = item.ref.deref();
        if (!pc || pc.signalingState === 'closed') {
          closed(id);
          continue;
        }
        const describe = (d: RTCSessionDescription | null) => (d ? { type: d.type as 'offer' | 'answer', sdp: d.sdp } : null);
        const local = describe(pc.localDescription);
        const remote = describe(pc.remoteDescription);
        const sdp = `${local?.type}${local?.sdp}|${remote?.type}${remote?.sdp}`;
        if ((local || remote) && sdp !== item.sdp) {
          item.sdp = sdp;
          send({ t: 'sdp', id, local, remote });
        }
        if (item.busy) continue;
        item.busy = true;
        (nativeGetStats.call(pc) as Promise<RTCStatsReport>)
          .then((report) => {
            const entries: any[] = [];
            report.forEach((entry) => {
              if (WANTED.has(entry.type)) entries.push(entry);
            });
            if (timer !== undefined) send({ t: 'stats', id, at: Date.now(), entries });
          })
          .catch(() => {})
          .finally(() => {
            item.busy = false;
          });
      }
    };

    document.addEventListener(HOOK_DOWN, (e) => {
      try {
        const command = JSON.parse((e as CustomEvent).detail) as HookCommand;
        if (command.t === 'announce') {
          for (const [id, item] of tracked) send({ t: 'pc-added', id, createdAt: item.createdAt, events: item.events });
        } else if (command.t === 'poll' && command.on) {
          // A new dashboard may have opened, so send the offer and answer again.
          for (const item of tracked.values()) item.sdp = '';
          if (timer === undefined) {
            timer = every(poll, 1000);
            poll();
          }
        } else if (command.t === 'poll' && !command.on && timer !== undefined) {
          cancel(timer);
          timer = undefined;
        }
      } catch {
        /* ignore malformed commands */
      }
    });

    // A Proxy keeps the prototype, static methods and instanceof working.
    const Wrapped: typeof RTCPeerConnection = new Proxy(Native, {
      construct(target, args, newTarget) {
        const pc = Reflect.construct(target, args, newTarget === Wrapped ? target : newTarget) as RTCPeerConnection;
        try {
          track(pc);
        } catch {
          /* never disturb the page */
        }
        return pc;
      },
    });

    try {
      Native.prototype.close = function close(this: RTCPeerConnection) {
        const result = nativeClose.call(this);
        const id = ids.get(this);
        if (id !== undefined) closed(id);
        return result;
      };
      Native.prototype.constructor = Wrapped;
      window.RTCPeerConnection = Wrapped;
      const legacy = window as unknown as { webkitRTCPeerConnection?: typeof RTCPeerConnection };
      if (legacy.webkitRTCPeerConnection) legacy.webkitRTCPeerConnection = Wrapped;
    } catch {
      /* the page locked these properties; leave them alone */
    }
  },
});
