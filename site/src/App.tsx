import { evaluate, type Issue, type Level } from '@lens/shared';
import { useMemo, useRef, useState } from 'react';
import { browserFacts, detectBrowser, type BrowserInfo } from './browser';
import { Details, Facts } from './Details';
import { rate, show, siteName } from './format';
import { ReportView } from './ReportView';
import { openReport, type Report } from './report';
import { clearEnded, connectionState, useStore, type Connection } from './store';

const BADGES: Record<Level | 'ended', [string, string]> = {
  good: ['✓', 'Good'],
  fair: ['!', 'Fair'],
  poor: ['✕', 'Poor'],
  waiting: ['…', 'Connecting'],
  ended: ['■', 'Ended'],
};

export function Badge({ level, ended }: { level: Level; ended: boolean }) {
  const key = ended ? 'ended' : level;
  const [icon, label] = BADGES[key];
  return (
    <span className={`badge ${key}`}>
      <i aria-hidden="true">{icon}</i>
      {label}
    </span>
  );
}

export function Issues({ issues, waiting }: { issues: Issue[]; waiting: boolean }) {
  if (issues.length === 0) return <p className="ok">{waiting ? 'Waiting for the call to connect.' : 'No problems found.'}</p>;
  return (
    <ul className="issues">
      {issues.map((i) => (
        <li key={i.title}>
          <strong>
            {i.severity === 'info' ? 'Note: ' : ''}
            {i.title}
          </strong>
          <span>{i.help}</span>
        </li>
      ))}
    </ul>
  );
}

export function App() {
  const store = useStore();
  const browser = useMemo(detectBrowser, []);
  const [tab, setTab] = useState<'calls' | 'browser'>('calls');
  const [selected, setSelected] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<{ file: string; reason: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const switchTab = (next: 'calls' | 'browser') => {
    setTab(next);
    setReport(null);
    setError(null);
  };
  const load = async (file: File | undefined) => {
    if (!file) return;
    try {
      setReport(await openReport(file));
      setError(null);
    } catch (e) {
      setReport(null);
      setError({ file: file.name, reason: e instanceof Error ? e.message : 'This file could not be opened.' });
    }
  };
  const open = store.connections.find((c) => c.info.id === selected);

  return (
    <>
      <header className="top">
        <h1>
          <img src="./icon.svg" alt="" width="32" height="32" /> WebRTC Lens
        </h1>
        <nav>
          <button type="button" aria-pressed={!report && tab === 'calls'} onClick={() => switchTab('calls')}>
            Live sessions
          </button>
          <button type="button" aria-pressed={report !== null} onClick={() => picker.current?.click()}>
            Open report
          </button>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              void load(e.target.files?.[0]);
              e.target.value = ''; // lets the same file be chosen again
            }}
          />
          <button type="button" aria-pressed={!report && tab === 'browser'} onClick={() => switchTab('browser')}>
            My browser
          </button>
        </nav>
      </header>
      <main>
        {error ? (
          <section className="empty" role="alert">
            <h2>File not supported</h2>
            <p>
              <b>{error.file}</b>
            </p>
            <p>{error.reason}</p>
            <div className="actions">
              <button type="button" className="primary" onClick={() => picker.current?.click()}>
                Choose another file
              </button>
              <button type="button" className="button" onClick={() => setError(null)}>
                Close
              </button>
            </div>
          </section>
        ) : report ? (
          <ReportView key={report.createdAt} report={report} onClose={() => setReport(null)} />
        ) : tab === 'browser' ? (
          <section className="panel">
            <h2>My browser</h2>
            <Facts facts={browserFacts(browser)} />
          </section>
        ) : store.extension !== 'ready' ? (
          <Setup browser={browser} status={store.extension} />
        ) : (
          <>
            {store.paused && <p className="panel">Data collection is paused. Turn it on again from the extension button in your browser toolbar.</p>}
            {open ? <Details key={open.info.id} connection={open} onBack={() => setSelected(null)} /> : <Overview connections={store.connections} now={store.now} paused={store.paused} onOpen={setSelected} />}
          </>
        )}
      </main>
      <footer>
        Your call data stays in this browser and is cleared when you close the page. <a href="./privacy.html" target="_blank" rel="noopener">Privacy</a>
      </footer>
    </>
  );
}

function Setup({ browser, status }: { browser: BrowserInfo; status: 'checking' | 'missing' | 'outdated' }) {
  if (status === 'checking') return <p className="panel">Looking for the extension…</p>;
  if (status === 'outdated')
    return (
      <section className="panel">
        <h2>Update needed</h2>
        <p>Your browser is running an older copy of the extension. Update it (if you loaded it manually, click its reload icon on the extensions page), then reload this page and your call tab.</p>
      </section>
    );
  if (!browser.supported)
    return (
      <section className="panel">
        <h2>Live calls are not available here</h2>
        <p>
          {browser.mobile ? 'Mobile browsers' : browser.name} cannot run the extension this site needs. Open this page in Chrome, Edge, Brave, Opera or Firefox on a computer.
        </p>
        <p>The “My browser” page still works.</p>
      </section>
    );
  return (
    <section className="panel setup">
      <h2>See your live calls in {browser.name}</h2>
      <p>Browsers do not let a website read calls in other tabs, so a small extension is needed once.</p>
      <ol>
        <li>
          {browser.storeUrl ? (
            <a className="primary" href={browser.storeUrl} target="_blank" rel="noreferrer">
              Get the extension for {browser.name}
            </a>
          ) : (
            'Install the WebRTC Lens extension. It is not in the store yet, so load it manually as described in the project README.'
          )}
        </li>
        <li>Reload this page.</li>
        <li>Join a call. If you are already in one, reload its tab.</li>
      </ol>
      <button type="button" className="primary" onClick={() => location.reload()}>
        I installed it, reload
      </button>
    </section>
  );
}

function Overview({ connections, now, paused, onOpen }: { connections: Connection[]; now: number; paused: boolean; onOpen: (id: string) => void }) {
  if (connections.length === 0)
    return (
      <section className="empty">
        <h2>Nothing found</h2>
        <p>No live sessions in this browser. Join a call, or reload its tab if you are already in one.</p>
      </section>
    );

  const groups = new Map<string, Connection[]>();
  for (const c of [...connections].sort((a, b) => Number(a.closedAt !== null) - Number(b.closedAt !== null))) {
    const key = `${c.info.tabId}|${c.info.site}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return (
    <>
      {[...groups].map(([key, list]) => (
        <section key={key}>
          <h2>{siteName(list[0]!.info.site)}</h2>
          <div className="cards">
            {list.map((c, i) => (
              <Card key={c.info.id} connection={c} label={list.length > 1 ? `Connection ${i + 1}` : 'Connection'} now={now} paused={paused} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ))}
      {connections.some((c) => c.closedAt !== null) && (
        <button type="button" className="link" onClick={clearEnded}>
          Clear ended sessions
        </button>
      )}
    </>
  );
}

function Card({ connection: c, label, now, paused, onOpen }: { connection: Connection; label: string; now: number; paused: boolean; onOpen: (id: string) => void }) {
  const health = evaluate(c.history, connectionState(c));
  const latest = c.history.at(-1);
  const ended = c.closedAt !== null;
  const stale = !ended && !paused && latest !== undefined && now - latest.at > 10_000;
  const main = health.issues.find((i) => i.severity !== 'info');
  return (
    <button type="button" className={ended ? 'panel card ended' : 'panel card'} onClick={() => onOpen(c.info.id)}>
      <span className="title">
        <strong>{label}</strong>
        <Badge level={health.level} ended={ended} />
      </span>
      <span>{stale ? 'No new data. The call tab may be asleep.' : ended ? 'This call has ended' : main ? main.title : health.level === 'waiting' ? 'Waiting for the call to connect' : 'No problems found'}</span>
      <span className="tiles">
        <Tile name="Sent" value={rate(latest?.route.sendKbps)} />
        <Tile name="Received" value={rate(latest?.route.recvKbps)} />
        <Tile name="Delay" value={show(latest?.route.rttMs, ' ms')} />
      </span>
    </button>
  );
}

const Tile = ({ name, value }: { name: string; value: string }) => (
  <span className="tile">
    <small>{name}</small>
    <b>{value}</b>
  </span>
);
