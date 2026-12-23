// Pasted video addresses. The server checks them by the same rules
// (Util::ParseVideoAddress in honuware's server components).
//
// Two shapes are accepted, detected from the URL rather than configured: a
// YouTube link, or a direct link to a video FILE. Anything else is refused,
// because the alternative is putting an arbitrary URL into an iframe on a
// site's own page.

export type VideoEmbed =
  | { kind: 'youtube'; videoId: string; embedUrl: string }
  | { kind: 'file'; url: string; mimeType: string }
  | { kind: 'invalid' };

// A YouTube id is 11 chars of [A-Za-z0-9_-] in practice. Bounded rather than
// pinned at 11 so a format change does not break every existing row, but still
// tight enough that nothing with a slash, a colon or a dot can pass — this
// string is interpolated into the embed URL.
const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;

const FILE_EXTENSIONS: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogg: 'video/ogg',
  ogv: 'video/ogg',
};

/** Whether `id` is safe to put in a YouTube embed address. */
export function isYouTubeVideoId(id: string | null | undefined): id is string {
  return typeof id === 'string' && YOUTUBE_ID.test(id);
}

function youtubeIdFrom(parsed: URL): string | null {
  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const path = parsed.pathname;

  // youtu.be/<id>
  if (host === 'youtu.be') {
    return path.slice(1).split('/')[0] || null;
  }
  if (host !== 'youtube.com' && host !== 'm.youtube.com'
      && host !== 'youtube-nocookie.com') {
    return null;
  }
  // youtube.com/watch?v=<id>
  if (path === '/watch') {
    return parsed.searchParams.get('v');
  }
  // youtube.com/shorts/<id> and /embed/<id> — including an already-normalized
  // URL, so re-saving a row does not reject what we ourselves produced.
  const match = /^\/(?:shorts|embed|v)\/([^/?#]+)/.exec(path);
  return match ? match[1] : null;
}

/**
 * Classify a video URL. Returns `invalid` for anything that is not a
 * recognisable YouTube link or a direct https link to a supported video file.
 *
 * The returned `embedUrl` is BUILT from the extracted id, never from the input
 * string — that is what makes it safe to hand to an iframe. Same for `url`,
 * which is re-serialised from the parsed URL.
 */
export function parseVideoUrl(raw: string | undefined | null): VideoEmbed {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { kind: 'invalid' };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { kind: 'invalid' };
  }

  // https only. An http embed would be blocked as mixed content on a site
  // served over https anyway, and `javascript:` / `data:` must never reach an
  // iframe or a <video> element.
  if (parsed.protocol !== 'https:') return { kind: 'invalid' };

  const videoId = youtubeIdFrom(parsed);
  if (videoId) {
    if (!isYouTubeVideoId(videoId)) return { kind: 'invalid' };
    // youtube-nocookie.com is YouTube's privacy-enhanced host: no tracking
    // cookie until the visitor actually presses play.
    return {
      kind: 'youtube',
      videoId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    };
  }

  const extension = (/\.([a-z0-9]+)$/i.exec(parsed.pathname)?.[1] ?? '')
    .toLowerCase();
  const mimeType = FILE_EXTENSIONS[extension];
  if (mimeType) {
    return { kind: 'file', url: parsed.toString(), mimeType };
  }

  return { kind: 'invalid' };
}

/** What a form says when it refuses a URL. */
export const VIDEO_URL_HELP =
  'Paste a YouTube link (youtube.com/watch, youtu.be or a Short) or a direct '
  + 'https link to an .mp4, .webm or .ogg file.';

/** How an embedded video plays. */
export interface VideoPlaybackOptions {
  /** Always MUTED autoplay — browsers block the alternative. */
  autoplay: boolean;
  /** YouTube only; a direct file carries no caption track to switch on. */
  showCaptions: boolean;
}

/**
 * Build the YouTube embed URL with playback parameters.
 *
 * WHAT IS AND IS NOT REMOVABLE, because this is a common misunderstanding and
 * the dead parameters are all over the internet:
 *
 *   - `modestbranding=1` — REMOVED by YouTube in August 2023. It used to
 *     shrink the logo. It does nothing now.
 *   - `showinfo=0` — REMOVED in 2018. It used to hide the title bar.
 *   - `rel=0` — still works, but since 2018 it no longer removes the
 *     end-of-video grid; it restricts those suggestions to the SAME channel.
 *     Worth sending, but it is not "no more videos".
 *
 * So the title, the share and settings buttons and the watermark cannot be
 * turned off through the IFrame API at all. The genuinely branding-free option
 * is a direct video file, which this feature also supports.
 *
 * What we CAN suppress, and do: same-channel suggestions (`rel=0`), video
 * annotations (`iv_load_policy=3`), and the keyboard shortcut overlay.
 */
export function youtubeEmbedUrl(
  videoId: string,
  options: VideoPlaybackOptions,
): string {
  const params: string[] = [
    // Related videos limited to this channel — the most that is still possible.
    'rel=0',
    // No annotation overlays.
    'iv_load_policy=3',
    // Play inline on iOS rather than hijacking the screen into fullscreen.
    'playsinline=1',
  ];
  if (options.autoplay) {
    // `mute=1` is NOT optional alongside autoplay: without it the browser
    // refuses to start and the visitor gets a frozen first frame.
    params.push('autoplay=1', 'mute=1');
  }
  // `cc_load_policy=1` forces captions ON. Omitted entirely when off, so the
  // viewer's own YouTube preference still wins — overriding someone who has
  // captions switched on for a reason would be the wrong kind of control.
  if (options.showCaptions) {
    params.push('cc_load_policy=1');
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.join('&')}`;
}
