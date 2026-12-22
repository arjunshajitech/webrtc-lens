import type { ViewerMessage } from '@lens/shared';
import { DASHBOARD_MATCH, DASHBOARD_URL, isDashboard } from '../../lib/config';

const list = document.querySelector<HTMLUListElement>('#calls')!;
const empty = document.querySelector<HTMLParagraphElement>('#empty')!;
const pausedBox = document.querySelector<HTMLInputElement>('#paused')!;
const calls = new Map<string, string>();

function render() {
  const perSite = new Map<string, number>();
  for (const site of calls.values()) perSite.set(site, (perSite.get(site) ?? 0) + 1);
  list.replaceChildren(
    ...[...perSite].map(([site, count]) => {
      const item = document.createElement('li');
      item.textContent = `${site.replace(/^https?:\/\//, '')} (${count} connection${count === 1 ? '' : 's'})`;
      return item;
    }),
  );
  empty.hidden = calls.size > 0;
}

browser.runtime.connect({ name: 'popup' }).onMessage.addListener((m: ViewerMessage) => {
  if (m.type === 'status') pausedBox.checked = m.paused;
  else if (m.type === 'pc-added') calls.set(m.call.id, m.call.site);
  else if (m.type === 'pc-closed') calls.delete(m.id);
  render();
});

pausedBox.addEventListener('change', () => void browser.storage.local.set({ paused: pausedBox.checked }));

document.querySelector('#open')!.addEventListener('click', async () => {
  const open = (await browser.tabs.query({ url: DASHBOARD_MATCH })).find((t) => isDashboard(t.url));
  if (open?.id !== undefined) {
    await browser.tabs.update(open.id, { active: true });
    if (open.windowId !== undefined) await browser.windows.update(open.windowId, { focused: true });
  } else {
    await browser.tabs.create({ url: DASHBOARD_URL });
  }
  window.close();
});
