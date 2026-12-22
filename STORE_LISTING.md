# Store listing texts

## Basics

- **Name:** WebRTC Lens
- **Category:** Developer Tools
- **Language:** English
- **Developer:** Arjun Shaji
- **Contact:** arjunshajitech@gmail.com
- **Website:** https://webrtc.arjunshaji.me
- **Privacy policy:** https://webrtc.arjunshaji.me/privacy.html

## Short description

See the quality of your live WebRTC calls in a simple dashboard. Data stays in your browser.

## Full description

WebRTC Lens shows what is happening inside your browser calls, in a view that is easier to read than the browser's built-in tools.

Join a call in one tab, open the dashboard in another, and see the quality live.

What you get
- A Good, Fair or Poor rating for each connection, with the main problem in plain words
- Connection and ICE status, with the IP addresses and ports in use
- Live values and graphs for each audio and video stream, covering the last 10 minutes
- The offer and answer of each connection, with passwords and keys removed
- Debug reports you can save as a file and open again later

Private by design
- Call data stays in your browser and is never uploaded
- No account, no analytics, no ads
- It never reads your camera picture, microphone sound or messages

Good to know
- Calls that started before you installed the extension need one reload of their tab
- It shows calls inside the browser, not calls in separate desktop apps
- Some values are not reported by every browser

## Single purpose (Chrome)

Show the live technical quality of the user's own WebRTC calls in a dashboard page.

## Permission reasons

- **Access to all websites (host permissions and content scripts):** WebRTC calls can happen on any website. The extension must be present before the page creates its connection, otherwise the call cannot be observed. On pages without a WebRTC connection, it collects nothing.
- **storage:** Saves one setting: whether the user paused data collection.
- **scripting:** Adds the extension's own bundled script back to open tabs after the extension is updated, so running calls stay visible without reloading them.
- **Remote code:** None. All code is included in the package.

## Data use answers

The extension processes the following on the user's device and passes it only to the dashboard page open in the same browser. Nothing is sent to the developer or to third parties.

- Website address (origin only) of pages with a WebRTC connection
- IP addresses and ports of both sides of the call
- Technical call statistics, and the offer and answer without passwords and keys

Not sold, not used for advertising or credit decisions, not used for anything other than the purpose above. Read each store's own definitions when filling in its form, because they differ on whether on-device processing must be declared.

## Notes for reviewers

1. Install the extension and open https://webrtc.arjunshaji.me.
2. Open https://webrtc.arjunshaji.me/test-call.html in a second window. It makes a call to itself without a camera or microphone.
3. Two connections appear on the dashboard. Click one, then click a stream to see its values and graphs.
