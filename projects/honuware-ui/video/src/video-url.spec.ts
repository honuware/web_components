import { isYouTubeVideoId, parseVideoUrl, youtubeEmbedUrl } from './video-url';

// The playback parameters on the embed URL.
describe('youtubeEmbedUrl', () => {
  const ID = 'dQw4w9WgXcQ';
  const params = (url: string) =>
    new URLSearchParams(url.split('?')[1] ?? '');

  it('always uses the privacy-enhanced host', () => {
    const url = youtubeEmbedUrl(ID, { autoplay: false, showCaptions: false });
    expect(url.startsWith(`https://www.youtube-nocookie.com/embed/${ID}?`))
      .toBe(true);
  });

  // The most that is still possible: `rel=0` limits end-of-video suggestions
  // to the same channel, and annotations are off. `modestbranding` and
  // `showinfo` are NOT sent — YouTube removed them (2023 and 2018), so sending
  // them would be cargo cult.
  it('suppresses what YouTube still allows to be suppressed', () => {
    const p = params(youtubeEmbedUrl(ID, { autoplay: false, showCaptions: false }));
    expect(p.get('rel')).toBe('0');
    expect(p.get('iv_load_policy')).toBe('3');
    expect(p.get('playsinline')).toBe('1');
    expect(p.has('modestbranding')).toBe(false);
    expect(p.has('showinfo')).toBe(false);
  });

  // Autoplay without mute does not start at all in any current browser, so the
  // two must always travel together.
  it('mutes whenever it autoplays', () => {
    const p = params(youtubeEmbedUrl(ID, { autoplay: true, showCaptions: false }));
    expect(p.get('autoplay')).toBe('1');
    expect(p.get('mute')).toBe('1');
  });

  it('sends neither autoplay nor mute when autoplay is off', () => {
    const p = params(youtubeEmbedUrl(ID, { autoplay: false, showCaptions: false }));
    expect(p.has('autoplay')).toBe(false);
    expect(p.has('mute')).toBe(false);
  });

  it('forces captions on only when asked', () => {
    expect(params(youtubeEmbedUrl(ID, { autoplay: false, showCaptions: true }))
      .get('cc_load_policy')).toBe('1');
    // Omitted rather than set to 0, so a viewer who keeps captions on for a
    // reason still gets them.
    expect(params(youtubeEmbedUrl(ID, { autoplay: false, showCaptions: false }))
      .has('cc_load_policy')).toBe(false);
  });

  it('interpolates only the video id into the path', () => {
    const url = youtubeEmbedUrl(ID, { autoplay: true, showCaptions: true });
    expect(url.split('?')[0])
      .toBe(`https://www.youtube-nocookie.com/embed/${ID}`);
  });
});

describe('isYouTubeVideoId', () => {
  it('takes an ID and nothing that could change the address it goes into', () => {
    expect(isYouTubeVideoId('dQw4w9WgXcQ')).toBeTrue();
    for (const id of ['', 'short', 'a.b.c.d', '../../evil', 'dQw4w9WgXcQ?x=1', 'a'.repeat(21), 'dQw4w9WgXcQ\n', null, undefined]) {
      expect(isYouTubeVideoId(id)).withContext(JSON.stringify(id) ?? 'undefined').toBeFalse();
    }
  });
});

// The two accepted video URL shapes, and everything else.
//
// The server's Util::ParseVideoAddress has the same rules. If a shape is added
// on one side it has to be added on the other, or a form will take an address
// the server refuses (or the other way round).
describe('parseVideoUrl', () => {
  const YOUTUBE_ID = 'dQw4w9WgXcQ';
  const EMBED = `https://www.youtube-nocookie.com/embed/${YOUTUBE_ID}`;

  // Every shape a studio might paste out of a browser's address bar or a
  // YouTube share button.
  const youtubeShapes = [
    `https://www.youtube.com/watch?v=${YOUTUBE_ID}`,
    `https://youtube.com/watch?v=${YOUTUBE_ID}`,
    `https://m.youtube.com/watch?v=${YOUTUBE_ID}`,
    `https://youtu.be/${YOUTUBE_ID}`,
    `https://www.youtube.com/shorts/${YOUTUBE_ID}`,
    `https://www.youtube.com/embed/${YOUTUBE_ID}`,
    // An already-normalized URL: re-saving a row must not reject what we
    // ourselves produced.
    EMBED,
    // Extra query parameters are what a share link actually looks like.
    `https://www.youtube.com/watch?v=${YOUTUBE_ID}&t=42s`,
    `https://youtu.be/${YOUTUBE_ID}?si=abc123`,
  ];

  for (const url of youtubeShapes) {
    it(`treats ${url} as YouTube and normalizes it`, () => {
      const parsed = parseVideoUrl(url);
      expect(parsed.kind).toBe('youtube');
      if (parsed.kind !== 'youtube') return;
      expect(parsed.videoId).toBe(YOUTUBE_ID);
      // Always the privacy-enhanced host, whatever was pasted — no tracking
      // cookie until the visitor presses play.
      expect(parsed.embedUrl).toBe(EMBED);
    });
  }

  const fileShapes: [string, string][] = [
    ['https://cdn.example.com/tour.mp4', 'video/mp4'],
    ['https://cdn.example.com/tour.webm', 'video/webm'],
    ['https://cdn.example.com/tour.ogg', 'video/ogg'],
    ['https://cdn.example.com/tour.ogv', 'video/ogg'],
    ['https://cdn.example.com/deep/path/tour.MP4', 'video/mp4'],
    // A signed CDN link still ends in the extension before the query.
    ['https://cdn.example.com/tour.mp4?token=abc', 'video/mp4'],
  ];

  for (const [url, mimeType] of fileShapes) {
    it(`treats ${url} as a direct file`, () => {
      const parsed = parseVideoUrl(url);
      expect(parsed.kind).toBe('file');
      if (parsed.kind !== 'file') return;
      expect(parsed.mimeType).toBe(mimeType);
    });
  }

  const rejected = [
    '',
    '   ',
    'not a url',
    // http would be blocked as mixed content anyway.
    'http://cdn.example.com/tour.mp4',
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
    // The ones that matter: a script URL must never reach an iframe.
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    // A real page, but not a video.
    'https://example.com/watch-me',
    'https://vimeo.com/123456',
    // YouTube, but not a video: a channel or a search.
    'https://www.youtube.com/@someone',
    'https://www.youtube.com/results?search_query=yoga',
    // An image, not a video.
    'https://cdn.example.com/photo.jpg',
    // Mentions youtube.com but is not hosted there — the host is parsed, not
    // searched for.
    'https://evil.test/?x=youtube.com/watch?v=abc',
    'https://evil.test/youtu.be/dQw4w9WgXcQ',
  ];

  for (const url of rejected) {
    it(`refuses ${JSON.stringify(url)}`, () => {
      expect(parseVideoUrl(url).kind).toBe('invalid');
    });
  }

  it('refuses null and undefined without throwing', () => {
    expect(parseVideoUrl(null).kind).toBe('invalid');
    expect(parseVideoUrl(undefined).kind).toBe('invalid');
  });

  it('refuses a YouTube id with characters that could escape the embed URL', () => {
    // The id is interpolated into the embed URL, so anything with a slash or a
    // dot in it must not survive.
    expect(parseVideoUrl('https://youtu.be/../../evil').kind).toBe('invalid');
    expect(parseVideoUrl('https://www.youtube.com/watch?v=a.b.c').kind)
      .toBe('invalid');
  });

  it('tolerates surrounding whitespace, which a paste often carries', () => {
    const parsed = parseVideoUrl(`  https://youtu.be/${YOUTUBE_ID}  `);
    expect(parsed.kind).toBe('youtube');
  });
});
