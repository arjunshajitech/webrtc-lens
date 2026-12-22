import { useState } from 'react';
import type { BrowserInfo } from './browser';

type Target = 'chrome' | 'firefox';

/** Shown until a store link is set in site/.env. */
export function ManualInstall({ browser }: { browser: BrowserInfo }) {
  const [target, setTarget] = useState<Target>(browser.family === 'firefox' ? 'firefox' : 'chrome');
  return (
    <>
      <div className="choices" role="group" aria-label="Browser">
        <button type="button" aria-pressed={target === 'chrome'} onClick={() => setTarget('chrome')}>
          Chrome, Edge, Brave, Opera
        </button>
        <button type="button" aria-pressed={target === 'firefox'} onClick={() => setTarget('firefox')}>
          Firefox
        </button>
      </div>
      {target === 'chrome' ? (
        <ol>
          <li>
            <a className="primary" href="./downloads/webrtc-lens-chrome.zip" download>
              Download for Chrome
            </a>
          </li>
          <li>Unzip the file. Keep the folder, because the browser runs the extension from it.</li>
          <li>
            Open a new tab and go to <code>chrome://extensions</code>
          </li>
          <li>
            Turn on <b>Developer mode</b>.
          </li>
          <li>
            Click <b>Load unpacked</b> and choose the unzipped folder.
          </li>
          <li>Reload this page, then join a call. If you are already in one, reload its tab.</li>
        </ol>
      ) : (
        <ol>
          <li>
            <a className="primary" href="./downloads/webrtc-lens-firefox.zip" download>
              Download for Firefox
            </a>
          </li>
          <li>
            Open a new tab and go to <code>about:debugging#/runtime/this-firefox</code>
          </li>
          <li>
            Click <b>Load Temporary Add-on</b> and choose the zip file. You do not need to unzip it.
          </li>
          <li>Reload this page, then join a call. If you are already in one, reload its tab.</li>
          <li className="muted">Firefox removes add-ons installed this way when it closes, so repeat these steps after a restart. Needs Firefox 128 or newer.</li>
        </ol>
      )}
    </>
  );
}
