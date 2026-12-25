import { Observable, of, throwError } from 'rxjs';
import {
  CreatedVideoShareLink,
  InstructorVideoInput,
  ManagedVideo,
  PlaybackDescriptor,
  VideoAccess,
  VideoCategory,
  VideoChapter,
  VideoChapterInput,
  VideoChapterKind,
  VideoInput,
  VideoInstructor,
  VideoLibraryGroup,
  VideoLibraryGroups,
  VideoLibraryKind,
  VideoLibraryQuery,
  VideoLibrarySuggestions,
  VideoNamedId,
  VideoNext,
  VideoPage,
  VideoProgress,
  VideoSavedView,
  VideoShareLink,
  VideoSummary,
  VideoTag,
  VideoTagVideos,
  VideoTranscript,
  VideoTranscriptLine,
  VideoTranscriptMatch,
  VideoTranscriptMatches,
  WatchableVideo,
} from '@honuware/ui/access';
import { hasSpokenWords, isGroupingKind, isNewVideo, parseVideoUrl, suggestFromVideos, videoChoices } from '@honuware/ui/video';
import type { VideoStackLevel } from '@honuware/ui/video';

/** How many lines a search sends, as the server does unless its app says otherwise. */
const TRANSCRIPT_SEARCH_LIMIT = 20;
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
  /** What is said in each video, in English, by the video's ID. A line without an end lasts 3 seconds. */
  transcripts?: Readonly<Record<number, (Pick<VideoTranscriptLine, 'start_ms' | 'text'> & Partial<VideoTranscriptLine>)[]>>;
  /** By default the five the server starts with. */
  chapterKinds?: VideoChapterKind[];
  /**
   * Who is signed in, for what is a person's own: watched, saved and views.
   * Null is a visitor. 1 by default.
   */
  viewerPersonId?: number | null;
  /** Categories besides those the videos name, in order. */
  categories?: string[];
  /** Who can be chosen as an instructor, besides those the videos name. */
  instructorChoices?: VideoInstructor[];
  /** A tag's videos in its order, by the tag's ID. */
  tagOrders?: Readonly<Record<number, number[]>>;
  /** How far the viewer got in each video, by its ID. */
  watched?: Readonly<Record<number, { position_ms?: number; finished?: boolean }>>;
  /** The videos the viewer saved. */
  saved?: number[];
  /** How many days a video counts as new. 5 by default. */
  newVideoDays?: number;
}

/** A video as the mock keeps it: how it's filed is always there. */
export type MockVideo = ManagedVideo & Required<Pick<ManagedVideo, 'instructors' | 'category' | 'tags' | 'added_at'>>;

const CHAPTER_KINDS: readonly VideoChapterKind[] = ['Explanation', 'Breakdown', 'Demo', 'Practice', 'Q&A']
  .map((name, index) => ({ id: index + 1, name, icon: '', sort_order: index + 1 }));

/**
 * In-memory {@link VideoAccess} simulator: a catalog with the server's checks
 * and its refusals (an error whose `status` and `error` are what
 * HttpErrorResponse carries). Share links work as the server's do: the token is
 * answered once, a list never holds it, and a link that is unknown, expired,
 * turned off, or to a video that isn't shared all answer the same 404.
 * `isManager` changes only which videos open. The filter stack answers as the
 * server's does, with its limits and its refusals, dates in UTC; what was
 * watched and saved is `viewerPersonId`'s, and a visitor's calls for those
 * answer 401.
 */
export class MockVideoAccess implements VideoAccess {
  /** The catalog, newest first. Tests may change it directly. */
  videos: MockVideo[] = [];
  /** The next call to any method fails with this, once. */
  failNextWith: { status: number; error?: unknown } | null = null;

  chapterKinds: VideoChapterKind[];
  /** In their order. */
  categories: VideoNamedId[] = [];
  tags: VideoNamedId[] = [];
  instructorChoices: VideoInstructor[] = [];
  /** A tag's videos in its order, by the tag's ID. A tag without an entry keeps none. */
  readonly tagOrders = new Map<number, number[]>();
  /** What the viewer watched, by the video's ID. */
  readonly watches = new Map<number, { position_ms: number; finished: boolean; at: number }>();
  /** The videos the viewer saved, the latest first. */
  savedIds: number[] = [];
  views: VideoSavedView[] = [];
  /** What is said in each video, by its ID. */
  readonly transcripts = new Map<number, VideoTranscriptLine[]>();
  viewerPersonId: number | null;
  newVideoDays: number;

  private readonly isManager: boolean;
  private readonly chapters = new Map<number, VideoChapterInput[]>();
  private readonly canWatch: (video: ManagedVideo) => boolean;
  private readonly shareLinks: { link: VideoShareLink; token: string }[] = [];
  private nextVideoId = 1;
  private nextShareLinkId = 1;
  // Above any ID a spec gives a category or a tag of its own.
  private nextId = 1000;
  private clock = 0;

  constructor(options: MockVideoAccessOptions = {}) {
    this.canWatch = options.canWatch ?? ((video) => video.visibility !== 'private' && video.visibility !== 'link');
    this.isManager = options.isManager ?? false;
    this.chapterKinds = options.chapterKinds ?? CHAPTER_KINDS.map((kind) => ({ ...kind }));
    for (const [videoId, chapters] of Object.entries(options.chapters ?? {})) {
      this.chapters.set(Number(videoId), chapters.map(
        ({ start_ms = 0, title = 'Chapter', kind_id = null }) => ({ start_ms, title, kind_id })));
    }
    for (const [videoId, lines] of Object.entries(options.transcripts ?? {})) {
      this.transcripts.set(Number(videoId), lines.map((line) => ({ end_ms: line.start_ms + 3000, ...line })));
    }
    this.viewerPersonId = options.viewerPersonId === undefined ? 1 : options.viewerPersonId;
    this.newVideoDays = options.newVideoDays ?? 5;
    for (const name of options.categories ?? []) {
      this.categories.push({ id: this.nextId++, name });
    }
    this.instructorChoices = (options.instructorChoices ?? []).map((choice) => ({ ...choice }));
    for (const given of options.videos ?? []) {
      this.add(given);
    }
    for (const [tagId, videoIds] of Object.entries(options.tagOrders ?? {})) {
      this.tagOrders.set(Number(tagId), [...videoIds]);
    }
    for (const [videoId, { position_ms = 0, finished = false }] of Object.entries(options.watched ?? {})) {
      this.watches.set(Number(videoId), { position_ms, finished, at: ++this.clock });
    }
    this.savedIds = [...(options.saved ?? [])];
  }

  listVideos(page: number, pageSize: number): Observable<VideoPage> {
    return this.answer(() => {
      if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        return refused('page', 'page starts at 1, and page_size is 1 to 100.');
      }
      const watchable = this.videos.filter((video) => video.status === 'ready' && this.canWatch(video));
      const start = (page - 1) * pageSize;
      return of({
        items: watchable.slice(start, start + pageSize).map((video) => this.summaryOf(video)),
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
    return this.answer(() => of(this.videos.map((video) => ({
      ...video, ...this.summaryOf(video), permission_ids: [...video.permission_ids],
    }))));
  }

  createVideo(video: VideoInput): Observable<number> {
    return this.answer(() => {
      const problem = problemWith(video) ?? this.problemWithFiling(video);
      if (problem) {
        return problem;
      }
      const { instructor_person_ids, category_id, tag_names, ...fields } = video;
      const added = this.add(fields);
      this.file(added, { instructor_person_ids, category_id, tag_names });
      return of(added.id);
    });
  }

  updateVideo(videoId: number, video: VideoInput | InstructorVideoInput): Observable<void> {
    return this.answer(() => {
      const existing = this.find(videoId);
      if (!existing) {
        return notFound();
      }
      // An instructor's save leaves out what only a manager changes, which stays as it is.
      const whole: VideoInput = {
        source_url: existing.source_url, status: existing.status, visibility: existing.visibility,
        permission_ids: existing.permission_ids, duration_ms: existing.duration_ms, ...video,
      };
      const problem = problemWith(whole) ?? this.problemWithFiling(video);
      if (problem) {
        return problem;
      }
      const { instructor_person_ids, category_id, tag_names, ...fields } = whole;
      Object.assign(existing, fields, { title: whole.title.trim(), updated_at: nowInMicroseconds() });
      this.file(existing, { instructor_person_ids, category_id, tag_names });
      return of(void 0);
    });
  }

  deleteVideo(videoId: number): Observable<void> {
    return this.answer(() => {
      if (!this.find(videoId)) {
        return notFound();
      }
      this.videos = this.videos.filter((video) => video.id !== videoId);
      for (const order of this.tagOrders.values()) {
        order.splice(0, order.length, ...order.filter((id) => id !== videoId));
      }
      this.watches.delete(videoId);
      this.transcripts.delete(videoId);
      this.savedIds = this.savedIds.filter((id) => id !== videoId);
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

  getVideoTranscript(videoId: number): Observable<VideoTranscript> {
    return this.answer(() => {
      const video = this.find(videoId);
      if (!video || !(this.isManager || (video.status === 'ready' && this.canWatch(video)))) {
        return notFound();
      }
      const lines = (this.transcripts.get(videoId) ?? []).map((line) => ({ ...line }));
      return of({ video_id: videoId, language: lines.length > 0 ? 'en' : null, lines });
    });
  }

  searchVideoTranscripts(text: string): Observable<VideoTranscriptMatches> {
    return this.answer(() => {
      if (Array.from(text.trim()).length > 100) {
        return refused('q', 'Search for 100 characters at most.');
      }
      if (!/[\p{L}\p{N}]/u.test(text)) {
        return refused('q', 'Type a word to look for.');
      }
      const found: { place: number; match: VideoTranscriptMatch }[] = [];
      for (const video of [...this.listed()].sort((a, b) => (b.added_at ?? 0) - (a.added_at ?? 0) || b.id - a.id)) {
        (this.transcripts.get(video.id) ?? []).filter((line) => hasSpokenWords(line.text, text))
          .forEach((line, place) => found.push({ place, match: { ...line, language: 'en', video: this.summaryOf(video) } }));
      }
      // Each video's first line before any video's second.
      found.sort((a, b) => a.place - b.place);
      return of({ items: found.slice(0, TRANSCRIPT_SEARCH_LIMIT).map(({ match }) => match), total: found.length });
    });
  }

  // --- Finding videos ---

  listVideoLibraryGroups(query: VideoLibraryQuery): Observable<VideoLibraryGroups> {
    return this.answer(() => {
      const asked = this.ask(query);
      if ('refusal' in asked) {
        return asked.refusal;
      }
      const grouping = asked.levels.filter((level) => isGroupingKind(level.kind));
      if (asked.open.length < grouping.length) {
        const level = grouping[asked.open.length];
        const kind = level.kind as VideoLibraryKind;
        const groups: VideoLibraryGroup[] = [];
        for (const id of level.ids) {
          const inGroup = asked.videos.filter((video) => videoChoices(video, kind).some((choice) => choice.id === id));
          if (inGroup.length > 0) {
            groups.push({ id, name: videoChoices(inGroup[0], kind).find((choice) => choice.id === id)!.name, count: inGroup.length });
          }
        }
        return of({ kind, groups });
      }
      if (query.day) {
        return refused('day', 'A day has no groups under it.');
      }
      const kind = !query.year ? 'year' : !query.month ? 'month' : 'day';
      const counts = new Map<number, number>();
      for (const video of asked.videos) {
        const part = dateOf(video)[kind];
        counts.set(part, (counts.get(part) ?? 0) + 1);
      }
      const groups = [...counts].sort(([a], [b]) => b - a).map(([id, count]) => ({ id, name: String(id), count }));
      return of({ kind, groups });
    });
  }

  listVideoLibraryVideos(query: VideoLibraryQuery, page: number, pageSize: number): Observable<VideoPage> {
    return this.answer(() => {
      if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        return refused('page', 'page starts at 1, and page_size is 1 to 100.');
      }
      const asked = this.ask(query);
      if ('refusal' in asked) {
        return asked.refusal;
      }
      // The place under the last Tag filter whose tags keep an order.
      const ordering = [...asked.effective].reverse()
        .find((level) => level.kind === 'tag' && level.ids.some((id) => this.tagOrders.has(id)));
      const placeOf = (video: MockVideo): number => {
        const places = (ordering?.ids ?? [])
          .map((id) => this.tagOrders.get(id)?.indexOf(video.id) ?? -1).filter((place) => place >= 0);
        return places.length > 0 ? Math.min(...places) : Number.MAX_SAFE_INTEGER;
      };
      const sorted = [...asked.videos].sort((a, b) =>
        placeOf(a) - placeOf(b) || (b.added_at ?? 0) - (a.added_at ?? 0) || b.id - a.id);
      const start = (page - 1) * pageSize;
      return of({ items: sorted.slice(start, start + pageSize).map((video) => this.summaryOf(video)), total: sorted.length });
    });
  }

  listVideoLibrarySuggestions(
    query: VideoLibraryQuery, kind: VideoLibraryKind, text: string, limit: number,
  ): Observable<VideoLibrarySuggestions> {
    return this.answer(() => {
      if (!isGroupingKind(kind)) {
        return refused('kind', 'kind is instructor, category or tag.');
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        return refused('limit', 'limit is 1 to 50.');
      }
      if (Array.from(text.trim()).length > 100) {
        return refused('text', 'The text is too long: 100 characters at most.');
      }
      const asked = this.ask(query);
      return 'refusal' in asked ? asked.refusal : of(suggestFromVideos(asked.videos, asked.levels, kind, text, limit));
    });
  }

  // --- Watched, saved and next ---

  listContinueWatching(): Observable<VideoSummary[]> {
    return this.answer(() => of(this.viewerPersonId === null ? [] : this.listed()
      .filter((video) => {
        const watch = this.watches.get(video.id);
        return !!watch && watch.position_ms > 0 && !watch.finished;
      })
      .sort((a, b) => this.watches.get(b.id)!.at - this.watches.get(a.id)!.at)
      .map((video) => this.summaryOf(video))));
  }

  listNextVideos(videoId: number, tagId?: number | null): Observable<VideoNext[]> {
    return this.answer(() => {
      const video = this.find(videoId);
      if (!video || !(this.isManager || this.listed().includes(video))) {
        return notFound();
      }
      const listed = this.listed();
      const items: VideoNext[] = [];
      for (const tag of video.tags.filter(({ id }) => (tagId ? id === tagId : true) && this.tagOrders.has(id))) {
        const order = this.tagOrders.get(tag.id)!;
        const place = order.indexOf(videoId);
        const next = place < 0 ? undefined : order.slice(place + 1)
          .map((id) => listed.find((candidate) => candidate.id === id)).find((candidate) => !!candidate);
        items.push({ tag: { ...tag }, video: next ? this.summaryOf(next) : null });
      }
      return of(items);
    });
  }

  saveVideoProgress(videoId: number, positionMs: number, durationMs?: number | null): Observable<VideoProgress> {
    return this.answer(() => this.own(videoId, (video) => {
      if (!Number.isInteger(positionMs) || positionMs < 0 || (durationMs ?? 0) < 0) {
        return refused('position_ms', "A position and a length can't be negative.");
      }
      const length = durationMs || video.duration_ms;
      const watch = this.watches.get(videoId) ?? { position_ms: 0, finished: false, at: 0 };
      // Watching again moves the position and leaves it finished.
      this.watches.set(videoId, {
        position_ms: positionMs, finished: watch.finished || (!!length && positionMs >= 0.9 * length), at: ++this.clock,
      });
      return of(this.progressOf(videoId));
    }));
  }

  markVideoWatched(videoId: number, watched: boolean): Observable<VideoProgress> {
    return this.answer(() => this.own(videoId, () => {
      const watch = this.watches.get(videoId) ?? { position_ms: 0, finished: false, at: ++this.clock };
      this.watches.set(videoId, { ...watch, finished: watched });
      return of(this.progressOf(videoId));
    }));
  }

  saveVideo(videoId: number): Observable<void> {
    return this.answer(() => this.own(videoId, () => {
      this.savedIds = [videoId, ...this.savedIds.filter((id) => id !== videoId)];
      return of(void 0);
    }));
  }

  unsaveVideo(videoId: number): Observable<void> {
    return this.answer(() => this.own(videoId, () => {
      this.savedIds = this.savedIds.filter((id) => id !== videoId);
      return of(void 0);
    }));
  }

  listSavedVideos(): Observable<VideoSummary[]> {
    return this.answer(() => this.signedIn(() => {
      const listed = this.listed();
      // One the viewer may no longer watch stays saved, and isn't shown.
      return of(this.savedIds.map((id) => listed.find((video) => video.id === id))
        .filter((video): video is MockVideo => !!video).map((video) => this.summaryOf(video)));
    }));
  }

  listSavedVideoViews(): Observable<VideoSavedView[]> {
    return this.answer(() => this.signedIn(() => of(this.views.map((view) => ({ ...view })))));
  }

  saveVideoView(view: { id?: number; name: string; stack: string; search: string }): Observable<number> {
    return this.answer(() => this.signedIn(() => {
      const name = view.name.trim();
      const existing = view.id === undefined ? undefined : this.views.find(({ id }) => id === view.id);
      if (view.id !== undefined && !existing) {
        return notFound('There is no such saved view.');
      }
      if (!name || Array.from(name).length > 60) {
        return refused('name', name ? 'The name is too long: 60 characters at most.' : 'Give the view a name.');
      }
      if (this.views.some((other) => other !== existing && sameName(other.name, name))) {
        return refused('name', 'You already have a view with that name.');
      }
      const stack = this.readStack(view.stack);
      if (!Array.isArray(stack)) {
        return stack;
      }
      if (existing) {
        Object.assign(existing, { name, stack: view.stack, search: view.search });
        return of(existing.id);
      }
      if (this.views.length >= 30) {
        return refused('name', 'You can keep 30 views. Delete one first.');
      }
      const id = this.nextId++;
      this.views.push({ id, name, stack: view.stack, search: view.search });
      return of(id);
    }));
  }

  deleteVideoView(viewId: number): Observable<void> {
    return this.answer(() => this.signedIn(() => {
      if (!this.views.some(({ id }) => id === viewId)) {
        return notFound('There is no such saved view.');
      }
      this.views = this.views.filter(({ id }) => id !== viewId);
      return of(void 0);
    }));
  }

  // --- Categories, tags and their order ---

  listVideoCategories(): Observable<VideoCategory[]> {
    return this.answer(() => of(this.categories.map(({ id, name }, index) => ({
      id, name, sort_order: index + 1, video_count: this.videos.filter((video) => video.category?.id === id).length,
    }))));
  }

  saveVideoCategory(name: string, id?: number): Observable<number> {
    return this.answer(() => {
      const existing = id === undefined ? undefined : this.categories.find((category) => category.id === id);
      if (id !== undefined && !existing) {
        return notFound('There is no such category.');
      }
      const problem = problemWithName(name)
        ?? (this.categories.some((other) => other !== existing && sameName(other.name, name))
          ? refused('name', 'There is already a category with that name.') : null);
      if (problem) {
        return problem;
      }
      if (existing) {
        existing.name = name.trim();
        this.rename('category', existing);
        return of(existing.id);
      }
      const added = { id: this.nextId++, name: name.trim() };
      this.categories.push(added);
      return of(added.id);
    });
  }

  reorderVideoCategories(ids: number[]): Observable<void> {
    return this.answer(() => {
      if (!sameSet(ids, this.categories.map(({ id }) => id))) {
        return conflict('The categories have changed since the list was read. Read it again.');
      }
      this.categories = ids.map((id) => this.categories.find((category) => category.id === id)!);
      return of(void 0);
    });
  }

  deleteVideoCategory(id: number): Observable<void> {
    return this.answer(() => {
      if (!this.categories.some((category) => category.id === id)) {
        return notFound('There is no such category.');
      }
      const count = this.videos.filter((video) => video.category?.id === id).length;
      if (count > 0) {
        return conflict(count === 1 ? '1 video is in this category. Move it to another first.'
          : `${count} videos are in this category. Move them to another first.`);
      }
      this.categories = this.categories.filter((category) => category.id !== id);
      return of(void 0);
    });
  }

  listVideoTags(): Observable<VideoTag[]> {
    return this.answer(() => of([...this.tags].sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => ({
      id, name, video_count: this.videosOfTag(id).length, ordered: this.tagOrders.has(id),
    }))));
  }

  renameVideoTag(id: number, name: string): Observable<void> {
    return this.answer(() => {
      const tag = this.tags.find((candidate) => candidate.id === id);
      if (!tag) {
        return notFound('There is no such tag.');
      }
      const problem = problemWithName(name)
        ?? (this.tags.some((other) => other !== tag && sameName(other.name, name))
          ? refused('name', 'There is already a tag with that name. Merge the two instead.') : null);
      if (problem) {
        return problem;
      }
      tag.name = name.trim();
      this.rename('tag', tag);
      return of(void 0);
    });
  }

  mergeVideoTags(id: number, intoId: number): Observable<void> {
    return this.answer(() => {
      if (id === intoId) {
        return refused('into_id', "A tag can't be merged into itself.");
      }
      const into = this.tags.find((tag) => tag.id === intoId);
      if (!into || !this.tags.some((tag) => tag.id === id)) {
        return notFound('There is no such tag.');
      }
      // The tag that stays keeps its order, and the others' videos come after.
      const order = this.tagOrders.get(intoId);
      for (const video of this.videosOfTag(id)) {
        video.tags = [...video.tags.filter((tag) => tag.id !== id && tag.id !== intoId), { ...into }];
        if (order && !order.includes(video.id)) {
          order.push(video.id);
        }
      }
      this.removeTag(id);
      return of(void 0);
    });
  }

  deleteVideoTag(id: number): Observable<void> {
    return this.answer(() => {
      if (!this.tags.some((tag) => tag.id === id)) {
        return notFound('There is no such tag.');
      }
      for (const video of this.videosOfTag(id)) {
        video.tags = video.tags.filter((tag) => tag.id !== id);
      }
      this.removeTag(id);
      return of(void 0);
    });
  }

  listVideoInstructorChoices(): Observable<VideoInstructor[]> {
    return this.answer(() => of([...this.instructorChoices]
      .sort((a, b) => a.name.localeCompare(b.name)).map((choice) => ({ ...choice }))));
  }

  listVideoTagVideos(tagId: number): Observable<VideoTagVideos> {
    return this.answer(() => {
      const current = this.tagVideos(tagId);
      return current ? of(current) : notFound('There is no such tag.');
    });
  }

  saveVideoTagOrder(tagId: number, videoIds: number[] | null): Observable<void> {
    return this.answer(() => {
      if (!this.tags.some((tag) => tag.id === tagId)) {
        return notFound('There is no such tag.');
      }
      if (videoIds === null) {
        this.tagOrders.delete(tagId);
      } else if (!sameSet(videoIds, this.videosOfTag(tagId).map(({ id }) => id))) {
        return conflict("The tag's videos have changed since the list was read. Here they are now.", this.tagVideos(tagId)!);
      } else {
        this.tagOrders.set(tagId, [...videoIds]);
      }
      return of(void 0);
    });
  }

  /** How one of the videos plays, whoever may watch it, or null when there is no such video. */
  playbackOf(videoId: number): PlaybackDescriptor | null {
    const video = this.find(videoId);
    return video ? playbackOf(video.source_url) : null;
  }

  private watchableOf(video: MockVideo): WatchableVideo {
    const chapters = (this.chapters.get(video.id) ?? []).map((chapter) => {
      const kind = this.chapterKinds.find(({ id }) => id === chapter.kind_id);
      return { ...chapter, kind: kind?.name ?? null, icon: kind?.icon ?? null };
    });
    return { ...this.summaryOf(video), playback: playbackOf(video.source_url), chapters };
  }

  /** The videos the library lists for the viewer: on the site, theirs to watch, and not by share link only. */
  private listed(): MockVideo[] {
    return this.videos.filter((video) => video.status === 'ready' && video.visibility !== 'link' && this.canWatch(video));
  }

  private summaryOf(video: MockVideo): VideoSummary {
    const { id, title, description, duration_ms, poster_photo_id, visibility, added_at } = video;
    const watch = this.watches.get(id);
    return {
      id, title, description, duration_ms, poster_photo_id, visibility,
      instructors: video.instructors.map((instructor) => ({ ...instructor })),
      category: video.category && { ...video.category },
      tags: video.tags.map((tag) => ({ ...tag })),
      added_at,
      ...(this.viewerPersonId === null ? {} : {
        saved: this.savedIds.includes(id), finished: watch?.finished ?? false, position_ms: watch?.position_ms ?? 0,
      }),
    };
  }

  private progressOf(videoId: number): VideoProgress {
    const { finished, position_ms } = this.watches.get(videoId)!;
    return { id: videoId, finished, position_ms };
  }

  private signedIn<T>(work: () => Observable<T>): Observable<T> {
    return this.viewerPersonId === null
      ? throwError(() => ({ status: 401, error: { type: 'not_authenticated', status: 401, detail: 'Login required' } }))
      : work();
  }

  /** For what is kept of a video for the viewer: 401 signed out, 404 for one the library doesn't list for them. */
  private own<T>(videoId: number, work: (video: MockVideo) => Observable<T>): Observable<T> {
    return this.signedIn(() => {
      const video = this.listed().find((candidate) => candidate.id === videoId);
      return video ? work(video) : notFound();
    });
  }

  private videosOfTag(tagId: number): MockVideo[] {
    return this.videos.filter((video) => video.tags.some((tag) => tag.id === tagId));
  }

  private tagVideos(tagId: number): VideoTagVideos | null {
    const tag = this.tags.find((candidate) => candidate.id === tagId);
    if (!tag) {
      return null;
    }
    const order = this.tagOrders.get(tagId) ?? [];
    const place = (video: MockVideo) => (order.includes(video.id) ? order.indexOf(video.id) : Number.MAX_SAFE_INTEGER);
    return {
      tag: { ...tag },
      items: this.videosOfTag(tagId).sort((a, b) => place(a) - place(b) || b.id - a.id).map((video) => ({
        id: video.id, title: video.title, status: video.status, hidden: false,
        position: order.includes(video.id) ? order.indexOf(video.id) + 1 : null,
      })),
    };
  }

  private removeTag(tagId: number): void {
    this.tags = this.tags.filter((tag) => tag.id !== tagId);
    this.tagOrders.delete(tagId);
  }

  /** Gives a renamed category or tag its new name on every video that has it. */
  private rename(kind: 'category' | 'tag', named: VideoNamedId): void {
    for (const video of this.videos) {
      if (kind === 'category' && video.category?.id === named.id) {
        video.category = { ...named };
      }
      video.tags = kind === 'tag' ? video.tags.map((tag) => (tag.id === named.id ? { ...named } : tag)) : video.tags;
    }
  }

  private problemWithFiling(video: Pick<VideoInput, 'instructor_person_ids' | 'category_id' | 'tag_names'>): Observable<never> | null {
    if (video.category_id && !this.categories.some(({ id }) => id === video.category_id)) {
      return refused('category_id', 'There is no such category.');
    }
    if ((video.instructor_person_ids ?? []).some((id) => !this.instructorChoices.some((choice) => choice.person_id === id))) {
      return refused('instructor_person_ids', "One of the instructors can't be chosen.");
    }
    if ((video.tag_names ?? []).some((name) => !name.trim() || Array.from(name.trim()).length > 50)
        || (video.tag_names ?? []).length > 30) {
      return refused('tag_names', 'A video has at most 30 tags, each of 1 to 50 characters.');
    }
    return null;
  }

  /** Files a video. A part left out is left alone; a tag name nobody has yet makes a tag. */
  private file(video: MockVideo, filing: Pick<VideoInput, 'instructor_person_ids' | 'category_id' | 'tag_names'>): void {
    if (filing.instructor_person_ids) {
      video.instructors = filing.instructor_person_ids
        .map((id) => ({ ...this.instructorChoices.find((choice) => choice.person_id === id)! }));
    }
    if (filing.category_id !== undefined) {
      const category = this.categories.find(({ id }) => id === filing.category_id);
      video.category = category ? { ...category } : null;
    }
    if (filing.tag_names) {
      const tags: VideoNamedId[] = [];
      for (const given of filing.tag_names) {
        let tag = this.tags.find((candidate) => sameName(candidate.name, given));
        if (!tag) {
          tag = { id: this.nextId++, name: given.trim() };
          this.tags.push(tag);
        }
        if (!tags.some(({ id }) => id === tag!.id)) {
          tags.push({ ...tag });
        }
      }
      // A video that loses a tag loses its place in that tag's order.
      for (const lost of video.tags.filter((old) => !tags.some(({ id }) => id === old.id))) {
        const order = this.tagOrders.get(lost.id);
        order?.splice(0, order.length, ...order.filter((id) => id !== video.id));
      }
      video.tags = tags;
    }
  }

  /** The stack as the server reads it, or its refusal. */
  private readStack(text: string): VideoStackLevel[] | Observable<never> {
    const levels: VideoStackLevel[] = [];
    for (const part of text ? text.split(';') : []) {
      const [kind, idText] = part.split(':', 2);
      if (!isGroupingKind(kind) && kind !== 'new' && kind !== 'unwatched' && kind !== 'saved') {
        return refused('stack', `A filter is instructor, category, tag, new, unwatched or saved, and "${kind.slice(0, 20)}" is none of them.`);
      }
      const ids = idText === undefined ? [] : idText.split(',');
      const wrong = ids.find((id) => !/^\d{1,15}$/.test(id));
      if (wrong !== undefined) {
        return refused('stack', `A choice is an ID, and "${wrong.slice(0, 20)}" isn't one.`);
      }
      levels.push({ kind, ids: ids.map(Number) });
    }
    return levels;
  }

  /** A question checked as the server checks it, with the videos it leaves. */
  private ask(query: VideoLibraryQuery):
    { levels: VideoStackLevel[]; effective: VideoStackLevel[]; open: number[]; videos: MockVideo[] } | { refusal: Observable<never> } {
    const levels = this.readStack(query.stack ?? '');
    if (!Array.isArray(levels)) {
      return { refusal: levels };
    }
    const openTexts = query.open ? query.open.split(';') : [];
    const notAnId = openTexts.find((id) => !/^\d{1,15}$/.test(id));
    if (notAnId !== undefined) {
      return { refusal: refused('open', `An opened group is an ID, and "${notAnId.slice(0, 20)}" isn't one.`) };
    }
    const open = openTexts.map(Number);
    const listed = this.listed();
    const problem = this.problemWithQuestion(levels, open, query, listed);
    if (problem) {
      return { refusal: problem };
    }
    // An opened filter is its one opened group.
    let opened = 0;
    const effective = levels.map((level) =>
      (isGroupingKind(level.kind) && opened < open.length ? { kind: level.kind, ids: [open[opened++]] } : level));
    const words = (query.search ?? '').toLowerCase().split(/\s+/).filter((word) => word);
    const videos = listed.filter((video) => {
      const date = dateOf(video);
      const text = [video.title, video.description, video.category?.name ?? '',
        ...video.tags.map((tag) => tag.name), ...video.instructors.map((instructor) => instructor.name)].join('\n').toLowerCase();
      return effective.every((level) => {
        switch (level.kind) {
          case 'new':
            return isNewVideo(video, this.newVideoDays);
          case 'unwatched':
            // Signed out, nobody is known to have finished anything.
            return this.viewerPersonId === null || !this.watches.get(video.id)?.finished;
          case 'saved':
            // Signed out, nobody is known to have saved anything.
            return this.viewerPersonId === null || this.savedIds.includes(video.id);
          default:
            return videoChoices(video, level.kind).some(({ id }) => level.ids.includes(id));
        }
      })
        && words.every((word) => text.includes(word))
        && (!query.year || date.year === query.year)
        && (!query.month || date.month === query.month)
        && (!query.day || date.day === query.day);
    });
    return { levels, effective, open, videos };
  }

  private problemWithQuestion(
    levels: VideoStackLevel[], open: number[], query: VideoLibraryQuery, listed: MockVideo[],
  ): Observable<never> | null {
    if (levels.length > 6) {
      return refused('stack', 'A stack has 6 filters at most.');
    }
    for (const { kind, ids } of levels) {
      if (!isGroupingKind(kind)) {
        if (ids.length > 0) {
          return refused('stack', `The ${kind} filter takes no choices.`);
        }
        continue;
      }
      if (ids.length === 0) {
        return refused('stack', `Choose at least one ${kind}.`);
      }
      if (ids.length > 20) {
        return refused('stack', 'A filter has 20 choices at most.');
      }
    }
    const grouping = levels.filter((level) => isGroupingKind(level.kind));
    if (open.length > grouping.length) {
      return refused('open', 'More groups are opened than the stack has filters with groups.');
    }
    const strayOpen = open.find((id, index) => !grouping[index].ids.includes(id));
    if (strayOpen !== undefined) {
      return refused('open', `The opened group ${strayOpen} isn't one of its filter's choices.`);
    }
    const { year, month, day } = query;
    if (day && !month) {
      return refused('day', 'A day needs its month.');
    }
    if (month && !year) {
      return refused('month', 'A month needs its year.');
    }
    if (year && (year < 1970 || year > 9999)) {
      return refused('year', 'There is no such year.');
    }
    if (month && (month < 1 || month > 12)) {
      return refused('month', 'There is no such month.');
    }
    if (day && (day < 1 || day > new Date(Date.UTC(year!, month!, 0)).getUTCDate())) {
      return refused('day', 'That month has no such day.');
    }
    if (Array.from(query.search ?? '').length > 100) {
      return refused('search', 'The search is too long: 100 characters at most.');
    }
    // An ID found on no video the viewer may watch is, to them, not there.
    for (const { kind, ids } of grouping) {
      const gone = ids.find((id) =>
        !listed.some((video) => videoChoices(video, kind as VideoLibraryKind).some((choice) => choice.id === id)));
      if (gone !== undefined) {
        return refused('stack', `There is no ${kind} ${gone}.`);
      }
    }
    return null;
  }

  private add(given: Partial<ManagedVideo>): MockVideo {
    const id = given.id ?? this.nextVideoId;
    this.nextVideoId = Math.max(this.nextVideoId, id) + 1;
    const now = nowInMicroseconds();
    const video: MockVideo = {
      instructors: [],
      category: null,
      tags: [],
      added_at: now,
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
    // Whatever a video names is there to be chosen.
    video.instructors = video.instructors.map((instructor) => ({ ...instructor }));
    video.tags = video.tags.map((tag) => ({ ...tag }));
    for (const instructor of video.instructors) {
      if (!this.instructorChoices.some((choice) => choice.person_id === instructor.person_id)) {
        this.instructorChoices.push({ ...instructor });
      }
    }
    for (const [named, known] of [[video.category ? [video.category] : [], this.categories], [video.tags, this.tags]] as const) {
      for (const one of named) {
        if (!known.some(({ id }) => id === one.id)) {
          known.push({ ...one });
          this.nextId = Math.max(this.nextId, one.id + 1);
        }
      }
    }
    this.videos = [video, ...this.videos].sort((a, b) => b.id - a.id);
    return video;
  }

  private find(videoId: number): MockVideo | undefined {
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

/** The year, month and day a video was added, in UTC; zeros for one that never was. */
function dateOf(video: MockVideo): { year: number; month: number; day: number } {
  if (video.added_at === null) {
    return { year: 0, month: 0, day: 0 };
  }
  const added = new Date(video.added_at / 1000);
  return { year: added.getUTCFullYear(), month: added.getUTCMonth() + 1, day: added.getUTCDate() };
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function sameSet(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && a.every((id) => b.includes(id));
}

function problemWithName(name: string): Observable<never> | null {
  const length = Array.from(name.trim()).length;
  return length === 0 ? refused('name', 'Give it a name.')
    : length > 50 ? refused('name', 'The name is too long: 50 characters at most.') : null;
}

function conflict(detail: string, more: object = {}): Observable<never> {
  return throwError(() => ({ status: 409, error: { type: 'conflict', status: 409, detail, ...more } }));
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
