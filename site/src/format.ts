import { isValue, type Metric } from '@lens/shared';

export function show(m: Metric | undefined, unit: string, digits = 0): string {
  if (m === 'unsupported') return 'Not supported';
  if (!isValue(m)) return '–';
  return `${m.toFixed(digits)}${unit}`;
}

export function rate(m: Metric | undefined): string {
  return isValue(m) && m >= 1000 ? `${(m / 1000).toFixed(1)} Mbps` : show(m, ' kbps');
}

export const siteName = (origin: string) => origin.replace(/^https?:\/\//, '');
export const clock = (at: number) => new Date(at).toLocaleTimeString();

export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
}

const TYPES: Record<string, string> = { host: 'local network', srflx: 'direct over internet', prflx: 'direct over internet', relay: 'relay server' };
export const routeName = (type: string | null) => (type ? (TYPES[type] ?? type) : 'unknown');
