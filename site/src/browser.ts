export type Family = 'chrome' | 'edge' | 'firefox' | 'safari' | 'other';

export interface BrowserInfo {
  family: Family;
  name: string;
  version: string;
  os: string;
  mobile: boolean;
  supported: boolean;
  storeUrl: string | null;
}

interface UAData {
  mobile: boolean;
  platform: string;
  brands: { brand: string; version: string }[];
}

export function detectBrowser(): BrowserInfo {
  const ua = navigator.userAgent;
  const data = (navigator as unknown as { userAgentData?: UAData }).userAgentData;
  const find = (re: RegExp) => re.exec(ua)?.[1];
  const iPad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const mobile = data?.mobile ?? (/Android|iPhone|iPad|Mobile/.test(ua) || iPad);

  let family: Family = 'other';
  let name = 'Unknown browser';
  let version = '';
  const table: [RegExp, Family, string][] = [
    [/Edg(?:A|iOS)?\/([\d.]+)/, 'edge', 'Microsoft Edge'],
    [/OPR\/([\d.]+)/, 'chrome', 'Opera'],
    [/(?:Firefox|FxiOS)\/([\d.]+)/, 'firefox', 'Firefox'],
    [/(?:Chrome|CriOS)\/([\d.]+)/, 'chrome', 'Chrome'],
    [/Version\/([\d.]+).*Safari/, 'safari', 'Safari'],
  ];
  for (const [re, f, n] of table) {
    const v = find(re);
    if (v) {
      [family, name, version] = [f, n, v];
      break;
    }
  }
  if ('brave' in navigator) name = 'Brave';

  const os =
    data?.platform ||
    (/Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) || iPad ? 'iOS / iPadOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown');

  const env = import.meta.env;
  const storeUrl =
    (family === 'edge' ? env.VITE_EDGE_STORE_URL || env.VITE_CHROME_STORE_URL : family === 'firefox' ? env.VITE_FIREFOX_STORE_URL : family === 'chrome' ? env.VITE_CHROME_STORE_URL : '') || null;

  return { family, name, version, os, mobile, supported: !mobile && (family === 'chrome' || family === 'edge' || family === 'firefox'), storeUrl };
}

function gpu(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return 'Not available';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const value = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return value;
  } catch {
    return 'Not available';
  }
}

function codecs(kind: 'audio' | 'video'): string {
  const skip = /^(rtx|red|ulpfec|flexfec-03|telephone-event|CN)$/i;
  const list = window.RTCRtpReceiver?.getCapabilities?.(kind)?.codecs.map((c) => c.mimeType.split('/')[1] ?? '') ?? [];
  return [...new Set(list)].filter((c) => c && !skip.test(c)).join(', ') || 'Not available';
}

export function browserFacts(b: BrowserInfo): [string, string][] {
  const yes = (v: unknown) => (v ? 'Yes' : 'No');
  const memory = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  return [
    ['Browser', `${b.name} ${b.version}`],
    ['Operating system', b.os],
    ['Processor threads', String(navigator.hardwareConcurrency ?? 'Not available')],
    ['Memory', memory ? `about ${memory} GB or more` : 'Not reported by this browser'],
    ['Graphics', gpu()],
    ['Video codecs', codecs('video')],
    ['Audio codecs', codecs('audio')],
    ['WebRTC calls', yes(window.RTCPeerConnection)],
    ['Camera and microphone', yes(navigator.mediaDevices?.getUserMedia)],
    ['Screen sharing', yes(navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices)],
    ['Encoded media transforms', yes('RTCRtpScriptTransform' in window)],
    ['WebCodecs', yes('VideoEncoder' in window)],
    ['WebTransport', yes('WebTransport' in window)],
  ];
}
