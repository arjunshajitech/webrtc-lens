const raw: string = import.meta.env.WXT_DASHBOARD_URL || 'http://localhost:5173/';

export const DASHBOARD_URL = raw.endsWith('/') ? raw : `${raw}/`;

const url = new URL(DASHBOARD_URL);
/** Match patterns cannot contain a port in Firefox, so the exact URL is checked at runtime. */
export const DASHBOARD_MATCH = `${url.protocol}//${url.hostname}/*`;

export const isDashboard = (href: string | undefined) => !!href?.startsWith(DASHBOARD_URL);
