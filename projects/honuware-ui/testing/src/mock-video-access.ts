import { Observable, of, throwError } from 'rxjs';
import {
  CreatedVideoShareLink,
  ManagedVideo,
  PlaybackDescriptor,
  VideoAccess,
  VideoChapter,
  VideoChapterInput,
  VideoChapterKind,
  VideoInput,
  VideoPage,
  VideoShareLink,
  VideoSummary,
  WatchableVideo,
} from '@honuware/ui/access';
import { parseVideoUrl } from '@honuware/ui/video';

const MICROSECONDS_PER_DAY = 24 * 60 * 60 * 1_000_000;

export interface MockVideoAccessOptions {
  /** Videos to start with; whatever isn't given is filled in. Listed newest first, by ID. */
  videos?: Partial<ManagedVideo>[];
  /** The videos the viewer may watch. By default every `ready` one but `private` and `link` ones. */
  canWatch?: (video: ManagedVideo) => boolean;
  /** Whether the viewer manages videos, and so may open every one of them. Off by default. */
  isManager?: boolean;
  /** Each video's chapters, by its ID. */
  chapters?: Readonly<Record<number, Partial<VideoChapter>[]>>;
  /** By default the five the server starts with. */
  chapterKinds?: VideoChapterKind[];
}

const CHAPTER_KINDS: readonly VideoChapterKind[] = ['Explanation', 'Breakdown', 'Demo', 'Practice', 'Q&A']
  .map((name, index) => ({ id: index + 1, name, icon: '', sort_order: index + 1 }));

/**
 * In-memory {@link VideoAccess} simulator: a catalog with the server's checks
 * and its refusals (an error whose `status` and `error` are what
 * HttpErrorResponse carries). Share links work as the server's do: the token is
 * answered once, a list never holds it, and a link that is unknown, expired,
 * turned off, or to a video that isn't shared all answer the same 404. Who is
 * signed in isn't simulated, and `isManager` changes only which videos open.
 */
export class MockVideoAccess implements VideoAccess {
  /** The catalog, newest first. Tests may change it directly. */
  videos: ManagedVideo[] = [];
  /** The next call to any method fails with this, once. */
  failNextWith: { status: number; error?: unknown } | null = null;

  chapterKinds: VideoChapterKind[];

  private readonly isManager: boolean;
  private readonly chapters = new Map<number, VideoChapterInput[]>();
  private readonly canWatch: (video: ManagedVideo) => boolean;
  private readonly shareLinks: { link: VideoShareLink; token: string }[] = [];
  private nextVideoId = 1;
  private nextShareLinkId = 1;

  constructor(options: MockVideoAccessOptions = {}) {
    this.canWatch = options.canWatch ?? ((video) => video.visibility !== 'private' && video.visibility !== 'link');
    this.isManager = options.isManager ?? false;
    this.chapterKinds = options.chapterKinds ?? CHAPTER_KINDS.map((kind) => ({ ...kind }));
    for (const [videoId, chapters] of Object.entries(options.chapters ?? {})) {
      this.chapters.set(Number(videoId), chapters.map(
        ({ start_ms = 0, title = 'Chapter', kind_id = null }) => ({ start_ms, title, kind_id })));
    }
    for (const given of options.videos ?? []) {
      this.add(given);
    }
  }

  listVideos(page: number, pageSize: number): Observable<VideoPage> {
    return this.answer(() => {
      if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        return refused('page', 'page starts at 1, and page_size is 1 to 100.');
      }
      const watchable = this.videos.filter((video) => video.status === 'ready' && this.canWatch(video));
      const start = (page - 1) * pageSize;
      return of({
        items: watchable.slice(start, start + pageSize).map(summaryOf),
        total: watchable.length,
      });
    });
  }

  getVideo(videoId: number): Observable<WatchableVideo> {
    return this.answer(() => {
      const video = this.find(videoId);
      return video && (this.isManager || (video.status === 'ready' && this.canWatch(video)))
        ? of(this.watchableOf(video)) : notFound();
    });
  }

  getVideoByShare(token: string): Observable<WatchableVideo> {
    return this.answer(() => {
      const shared = this.shareLinks.find((entry) => entry.token === token)?.link;
      const video = shared && this.find(shared.video_id);
      const works = shared && video
        && shared.revoked_at === null
        && (shared.expires_at === null || shared.expires_at > nowInMicroseconds())
        && video.status === 'ready' && video.visibility !== 'private';
      return works ? of(this.watchableOf(video)) : notFound();
    });
  }

  listManagedVideos(): Observable<ManagedVideo[]> {
    return this.answer(() => of(this.videos.map((video) => ({ ...video, permission_ids: [...video.permission_ids] }))));
  }

  createVideo(video: VideoInput): Observable<number> {
    return this.answer(() => problemWith(video) ?? of(this.add(video).id));
  }

  updateVideo(videoId: number, video: VideoInput): Observable<void> {
    return this.answer(() => {
      const existing = this.find(videoId);
      if (!existing) {
        return notFound();
      }
      const problem = problemWith(video);
      if (problem) {
        return problem;
      }
      Object.assign(existing, video, { title: video.title.trim(), updated_at: nowInMicroseconds() });
      return of(void 0);
    });
  }

  deleteVideo(videoId: number): Observable<void> {
    return this.answer(() => {
      if (!this.find(videoId)) {
        return notFound();
      }
      this.videos = this.videos.filter((video) => video.id !== videoId);
      return of(void 0);
    });
  }

  listVideoShareLinks(videoId: number): Observable<VideoShareLink[]> {
    return this.answer(() => this.find(videoId)
      ? of(this.shareLinks.filter(({ link }) => link.video_id === videoId).map(({ link }) => ({ ...link })))
      : notFound());
  }

  createVideoShareLink(videoId: number, expiresInDays: number): Observable<CreatedVideoShareLink> {
    return this.answer(() => {
      if (!Number.isInteger(expiresInDays) || expiresInDays < 0 || expiresInDays > 3650) {
        return refused('expires_in_days', 'expires_in_days is a number of days up to 3650, or 0 for never.');
      }
      if (!this.find(videoId)) {
        return notFound();
      }
      const now = nowInMicroseconds();
      const id = this.nextShareLinkId++;
      const token = `mock_token-${id}`;
      this.shareLinks.push({
        token,
        link: {
          id,
          video_id: videoId,
          expires_at: expiresInDays === 0 ? null : now + expiresInDays * MICROSECONDS_PER_DAY,
          revoked_at: null,
          created_by_person_id: 1,
          created_at: now,
        },
      });
      return of({ id, token });
    });
  }

  revokeVideoShareLink(shareLinkId: number): Observable<void> {
    return this.answer(() => {
      const shared = this.shareLinks.find((entry) => entry.link.id === shareLinkId);
      if (!shared) {
        return notFound('There is no such share link.');
      }
      shared.link.revoked_at ??= nowInMicroseconds();
      return of(void 0);
    });
  }

  saveVideoChapters(videoId: number, chapters: VideoChapterInput[]): Observable<void> {
    return this.answer(() => {
      const video = this.find(videoId);
      if (!video) {
        return notFound();
      }
      let previousStart = -1;
      for (const [index, { start_ms, title, kind_id }] of chapters.entries()) {
        if (start_ms < 0) {
          return refused(`chapters[${index}].start_ms`, "A chapter can't start before the video.");
        }
        if (start_ms <= previousStart) {
          return refused(`chapters[${index}].start_ms`, 'Each chapter must start later than the one before it.');
        }
        if (video.duration_ms !== null && start_ms >= video.duration_ms) {
          return refused(`chapters[${index}].start_ms`, "A chapter can't start after the video ends.");
        }
        if (!title.trim()) {
          return refused(`chapters[${index}].title`, 'Give every chapter a title.');
        }
        if (kind_id !== null && !this.chapterKinds.some((kind) => kind.id === kind_id)) {
          return refused('chapters', "One of the chapter kinds doesn't exist.");
        }
        previousStart = start_ms;
      }
      this.chapters.set(videoId, chapters.map((chapter) => ({ ...chapter, title: chapter.title.trim() })));
      return of(void 0);
    });
  }

  listVideoChapterKinds(): Observable<VideoChapterKind[]> {
    return this.answer(() => of(this.chapterKinds.map((kind) => ({ ...kind }))));
  }

  /** How one of the videos plays, whoever may watch it, or null when there is no such video. */
  playbackOf(videoId: number): PlaybackDescriptor | null {
    const video = this.find(videoId);
    return video ? playbackOf(video.source_url) : null;
  }

  private watchableOf(video: ManagedVideo): WatchableVideo {
    const chapters = (this.chapters.get(video.id) ?? []).map((chapter) => {
      const kind = this.chapterKinds.find(({ id }) => id === chapter.kind_id);
      return { ...chapter, kind: kind?.name ?? null, icon: kind?.icon ?? null };
    });
    return { ...summaryOf(video), playback: playbackOf(video.source_url), chapters };
  }

  private add(given: Partial<ManagedVideo>): ManagedVideo {
    const id = given.id ?? this.nextVideoId;
    this.nextVideoId = Math.max(this.nextVideoId, id) + 1;
    const now = nowInMicroseconds();
    const video: ManagedVideo = {
      title: `Video ${id}`,
      description: '',
      duration_ms: null,
      poster_photo_id: null,
      visibility: 'public',
      status: 'ready',
      source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      permission_ids: [],
      created_at: now,
      updated_at: now,
      ...given,
      id,
    };
    video.title = video.title.trim();
    this.videos = [video, ...this.videos].sort((a, b) => b.id - a.id);
    return video;
  }

  private find(videoId: number): ManagedVideo | undefined {
    return this.videos.find((video) => video.id === videoId);
  }

  private answer<T>(work: () => Observable<T>): Observable<T> {
    if (this.failNextWith) {
      const failure = this.failNextWith;
      this.failNextWith = null;
      return throwError(() => failure);
    }
    return work();
  }
}

function nowInMicroseconds(): number {
  return Date.now() * 1000;
}

function summaryOf(video: ManagedVideo): VideoSummary {
  const { id, title, description, duration_ms, poster_photo_id, visibility } = video;
  return { id, title, description, duration_ms, poster_photo_id, visibility };
}

// The form reads an address by the server's rules, so this does as well.
export function playbackOf(sourceUrl: string): PlaybackDescriptor {
  const video = parseVideoUrl(sourceUrl);
  switch (video.kind) {
    case 'youtube':
      return { kind: 'youtube', youtube_id: video.videoId, url: null, mime_type: null };
    case 'file':
      return { kind: 'file', youtube_id: null, url: video.url, mime_type: video.mimeType };
    case 'invalid':
      return { kind: 'none', youtube_id: null, url: null, mime_type: null };
  }
}

function problemWith(video: VideoInput): Observable<never> | null {
  if (!video.title.trim()) {
    return refused('title', 'Give the video a title.');
  }
  if (playbackOf(video.source_url).kind === 'none') {
    return refused('source_url', 'Paste a YouTube link (youtube.com/watch, youtu.be or a Short) or a direct '
      + 'https link to an .mp4, .webm or .ogg file.');
  }
  if (video.visibility === 'permission' && video.permission_ids.length === 0) {
    return refused('permission_ids', 'Choose at least one permission that can watch.');
  }
  if (video.visibility !== 'permission' && video.permission_ids.length > 0) {
    return refused('permission_ids', 'Permissions go only with the permission visibility.');
  }
  return null;
}

function refused(field: string, detail: string): Observable<never> {
  return throwError(() => ({
    status: 400,
    error: { type: 'validation_error', status: 400, detail, field },
  }));
}

function notFound(detail = 'There is no such video.'): Observable<never> {
  return throwError(() => ({ status: 404, error: { type: 'not_found', status: 404, detail } }));
}
