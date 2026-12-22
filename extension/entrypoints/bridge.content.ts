import { EXT_SOURCE, PROTOCOL_VERSION, SITE_SOURCE, type SiteMessage, type ViewerMessage } from '@lens/shared';
import { DASHBOARD_MATCH, isDashboard } from '../lib/config';

/** Runs only on the dashboard site and links it to the extension. */
export default defineContentScript({
  matches: [DASHBOARD_MATCH],
  runAt: 'document_start',
  main() {
    if (!isDashboard(location.href)) return;

    let port: ReturnType<typeof browser.runtime.connect> | null = null;
    let wanted = false;
    let keepAlive: ReturnType<typeof setInterval> | undefined;

    const toSite = (message: ViewerMessage) => window.postMessage({ source: EXT_SOURCE, message }, location.origin);
    const hello = () => {
      try {
        toSite({ type: 'hello', protocol: PROTOCOL_VERSION, version: browser.runtime.getManifest().version });
      } catch {
        /* the extension was reloaded; a newer copy of this script answers instead */
      }
    };

    const stop = () => {
      clearInterval(keepAlive);
      port?.disconnect();
      port = null;
    };

    const start = () => {
      if (port || !wanted) return;
      try {
        const opened = browser.runtime.connect({ name: 'dashboard' });
        port = opened;
        opened.onMessage.addListener((m: ViewerMessage) => toSite(m));
        opened.onDisconnect.addListener(() => {
          if (port !== opened) return;
          clearInterval(keepAlive);
          port = null;
          setTimeout(start, 1000);
        });
        // Messages keep the background awake while the dashboard is open.
        keepAlive = setInterval(() => opened.postMessage({ type: 'ping' }), 20_000);
      } catch {
        // The extension was updated or removed; the page must be reloaded.
        port = null;
      }
    };

    window.addEventListener('message', (e) => {
      if (e.source !== window || e.origin !== location.origin || e.data?.source !== SITE_SOURCE) return;
      const message = e.data.message as SiteMessage;
      if (message?.type === 'hello') hello();
      else if (message?.type === 'subscribe') {
        wanted = true;
        start();
      } else if (message?.type === 'unsubscribe') {
        wanted = false;
        stop();
      }
    });
    hello();
  },
});
