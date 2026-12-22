import type { CallInfo, FrameMessage, PcEvent, ViewerMessage } from '@lens/shared';
import { isDashboard } from '../lib/config';

type Port = Parameters<Parameters<typeof browser.runtime.onConnect.addListener>[0]>[0];

const originOf = (url: string | undefined): string | null => {
  try {
    const origin = new URL(url ?? '').origin;
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
};

export default defineBackground(() => {
  const frames = new Map<Port, Map<string, { call: CallInfo; events: PcEvent[] }>>();
  const dashboards = new Set<Port>();
  const popups = new Set<Port>();
  let paused = false;

  const post = (port: Port, message: unknown) => {
    try {
      port.postMessage(message);
    } catch {
      /* the other end just closed */
    }
  };
  const toDashboards = (m: ViewerMessage) => dashboards.forEach((p) => post(p, m));
  const toAll = (m: ViewerMessage) => {
    toDashboards(m);
    popups.forEach((p) => post(p, m));
  };
  const pollMessage = () => ({ type: 'poll', on: dashboards.size > 0 && !paused });
  const updatePolling = () => frames.forEach((_, port) => post(port, pollMessage()));

  const ready = browser.storage.local.get('paused').then((v) => {
    paused = v.paused === true;
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.paused) return;
    paused = changes.paused.newValue === true;
    toAll({ type: 'status', paused });
    updatePolling();
  });

  const inject = (tabId: number, file: '/content-scripts/relay.js' | '/content-scripts/bridge.js', allFrames: boolean) =>
    browser.scripting.executeScript({ target: { tabId, allFrames }, files: [file], injectImmediately: true }).catch(() => {
      /* pages such as the web store do not allow this */
    });

  /**
   * After a suspension this worker knows no calls, so ask pages to report again.
   * Tabs that do not answer lost our script when the extension was reloaded, so add it again.
   * The page hook in those tabs still knows the running calls.
   */
  const wakeFrames = async () => {
    const tabs = await browser.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    await Promise.all(
      tabs.map(async ({ id, discarded }) => {
        if (id === undefined || discarded) return;
        const answered = await browser.tabs.sendMessage(id, { type: 'wake' }).catch(() => false);
        if (answered !== true) await inject(id, '/content-scripts/relay.js', true);
      }),
    );
  };

  // Reconnect dashboards that were already open when the extension was installed or reloaded.
  browser.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason !== 'install' && reason !== 'update') return;
    for (const tab of await browser.tabs.query({ url: ['http://*/*', 'https://*/*'] })) {
      if (tab.id !== undefined && isDashboard(tab.url)) void inject(tab.id, '/content-scripts/bridge.js', false);
    }
  });

  const addViewer = async (port: Port, group: Set<Port>) => {
    group.add(port);
    port.onDisconnect.addListener(() => {
      group.delete(port);
      updatePolling();
    });
    await ready;
    post(port, { type: 'status', paused } satisfies ViewerMessage);
    for (const calls of frames.values()) {
      for (const { call, events } of calls.values()) post(port, { type: 'pc-added', call, events } satisfies ViewerMessage);
    }
    updatePolling();
    await wakeFrames();
  };

  const addFrame = (port: Port) => {
    const calls = new Map<string, { call: CallInfo; events: PcEvent[] }>();
    frames.set(port, calls);
    const frameOrigin = originOf(port.sender?.url);
    const site = originOf(port.sender?.tab?.url) ?? frameOrigin ?? 'Unknown site';

    port.onMessage.addListener((m: FrameMessage) => {
      if (m.type === 'pc-added') {
        const call: CallInfo = {
          id: m.id,
          tabId: port.sender?.tab?.id ?? -1,
          site,
          frameSite: frameOrigin && frameOrigin !== site ? frameOrigin : null,
          createdAt: m.createdAt,
        };
        calls.set(m.id, { call, events: [...m.events] });
        toAll({ type: 'pc-added', call, events: m.events });
        return;
      }
      const known = calls.get(m.id);
      if (!known) return;
      if (m.type === 'stats' || m.type === 'sdp') toDashboards(m);
      else if (m.type === 'pc-event') {
        known.events.push(m.event);
        if (known.events.length > 100) known.events.shift();
        toDashboards(m);
      } else {
        calls.delete(m.id);
        toAll(m);
      }
    });
    port.onDisconnect.addListener(() => {
      frames.delete(port);
      for (const id of calls.keys()) toAll({ type: 'pc-closed', id, at: Date.now() });
    });
    void ready.then(() => post(port, pollMessage()));
  };

  browser.runtime.onConnect.addListener((port) => {
    if (port.name === 'call') addFrame(port);
    else if (port.name === 'dashboard' && isDashboard(port.sender?.url)) void addViewer(port, dashboards);
    else if (port.name === 'popup' && !port.sender?.tab) void addViewer(port, popups);
    else port.disconnect();
  });
});
