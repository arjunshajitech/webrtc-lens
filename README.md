<p align="center">
  <a href="https://webrtc.arjunshaji.me"><img src="site/public/icon.svg" alt="WebRTC Lens logo" width="120"></a>
</p>

<h1 align="center">WebRTC Lens</h1>

<p align="center">
  See why your WebRTC call is bad, live in your browser.<br>
  Export it as a file, and someone else can open it and investigate.
</p>

<p align="center">
  <a href="https://webrtc.arjunshaji.me"><b>webrtc.arjunshaji.me</b></a>
</p>

Install steps, downloads and privacy details are all on the website.

## Development

    npm install
    npm run build
    npm run dev:site

For local work, set `WXT_DASHBOARD_URL=http://localhost:5173/` in `extension/.env` before building, then load `extension/.output/chrome-mv3` in `chrome://extensions`.
