import { isValue, type Stream } from '@lens/shared';

export interface MediaIds {
  streamIds: string[];
  trackId: string | null;
}

/** getStats() has no stream ID, so read it from the "msid" lines of the offer or answer. */
export function mediaIds(sdp: string | undefined, s: Stream): MediaIds {
  const none: MediaIds = { streamIds: [], trackId: null };
  if (!sdp) return none;
  const sections = sdp.split(/\r?\n(?=m=)/).slice(1).map((section) => section.split(/\r?\n/));
  const ssrcPrefix = isValue(s.ssrc) ? `a=ssrc:${s.ssrc} ` : null;

  // Older format: the ID is attached to the SSRC.
  const bySsrc = ssrcPrefix ? sections.flat().filter((l) => l.startsWith(`${ssrcPrefix}msid:`)).map((l) => l.slice(ssrcPrefix.length)) : [];
  const section =
    sections.find((lines) => s.mid !== null && lines.includes(`a=mid:${s.mid}`)) ??
    sections.find((lines) => ssrcPrefix !== null && lines.some((l) => l.startsWith(ssrcPrefix)));
  const inSection = (section ?? []).filter((l) => l.startsWith('a=msid:')).map((l) => l.slice(2));

  const pairs = (bySsrc.length ? bySsrc : inSection).map((l) => l.slice('msid:'.length).trim().split(/\s+/));
  return {
    // "-" means the track was sent without a stream.
    streamIds: [...new Set(pairs.map((p) => p[0] ?? '').filter((id) => id && id !== '-'))],
    trackId: pairs[0]?.[1] ?? null,
  };
}
