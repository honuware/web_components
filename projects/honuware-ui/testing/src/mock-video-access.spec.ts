import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { HONUWARE_VIDEO_ACCESS, VideoInput } from '@honuware/ui/access';
import { MockVideoAccess } from './mock-video-access';
import { HonuwareAccessMocks, provideHonuwareAccessMock } from './provide-honuware-access-mock';

const INPUT: VideoInput = {
  title: 'Foot Locks',
  description: '',
  source_url: 'https://youtu.be/dQw4w9WgXcQ',
  status: 'ready',
  visibility: 'public',
  permission_ids: [],
  duration_ms: null,
};

// The mock answers at once, so what a call gives is there on the next line.
function valueOf<T>(call: Observable<T>): T {
  let value!: T;
  call.subscribe((answer) => (value = answer));
  return value;
}

function refusalOf(call: Observable<unknown>): { status: number; error: { field?: string; detail: string } } {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let refusal: any;
  call.subscribe({ error: (error) => (refusal = error) });
  return refusal;
}

describe('MockVideoAccess', () => {
  it('lists only what a viewer may watch, newest first and a page at a time', () => {
    const access = new MockVideoAccess({
      videos: [
        { title: 'One' }, { title: 'Two' }, { title: 'Three' },
        { title: 'Draft', status: 'draft' },
        { title: 'Managers', visibility: 'private' },
        { title: 'Linked', visibility: 'link' },
      ],
    });
    const first = valueOf(access.listVideos(1, 2));
    expect(first.total).toBe(3);
    expect(first.items.map((video) => video.title)).toEqual(['Three', 'Two']);
    expect(valueOf(access.listVideos(2, 2)).items.map((video) => video.title)).toEqual(['One']);
    expect(refusalOf(access.listVideos(0, 2)).status).toBe(400);
    expect(refusalOf(access.listVideos(1, 101)).status).toBe(400);
  });

  it('answers the same 404 for a video that is hidden and one that is not there', () => {
    const access = new MockVideoAccess({
      videos: [{ id: 1, status: 'draft' }, { id: 2 }],
      canWatch: (video) => video.id !== 2,
    });
    expect(refusalOf(access.getVideo(1)).status).toBe(404);
    expect(refusalOf(access.getVideo(1))).toEqual(refusalOf(access.getVideo(99)));
    expect(refusalOf(access.getVideo(2))).toEqual(refusalOf(access.getVideo(99)));
  });

  it("answers a video's transcript only to somebody who may watch it", () => {
    const access = new MockVideoAccess({
      videos: [{ id: 1 }, { id: 2 }, { id: 3, visibility: 'private' }],
      transcripts: { 1: [{ start_ms: 0, text: 'Hello.' }, { start_ms: 4000, end_ms: 9000, text: 'Point your toes.' }], 3: [{ start_ms: 0, text: 'Secret.' }] },
    });
    expect(valueOf(access.getVideoTranscript(1))).toEqual({
      video_id: 1, language: 'en',
      lines: [{ start_ms: 0, end_ms: 3000, text: 'Hello.' }, { start_ms: 4000, end_ms: 9000, text: 'Point your toes.' }],
    });
    expect(valueOf(access.getVideoTranscript(2))).toEqual({ video_id: 2, language: null, lines: [] });
    expect(refusalOf(access.getVideoTranscript(3))).toEqual(refusalOf(access.getVideoTranscript(99)));
    expect(refusalOf(access.getVideoTranscript(3)).status).toBe(404);
    access.deleteVideo(1).subscribe();
    expect(access.transcripts.has(1)).toBeFalse();
  });

  it("searches what is said, each video's first line before any video's second", () => {
    const lines = (...texts: string[]) => texts.map((text, index) => ({ start_ms: index * 5000, end_ms: index * 5000 + 3000, text }));
    const access = new MockVideoAccess({
      videos: [
        { id: 1, title: 'Old', added_at: 1 }, { id: 2, title: 'New', added_at: 2 },
        { id: 3, visibility: 'private' }, { id: 4, visibility: 'link' },
      ],
      transcripts: { 1: lines('Point your toes.', 'Toes again.'), 2: lines('Hello.', 'Your toe.', 'Toes!'), 3: lines('Toes.'), 4: lines('Toes.') },
    });
    const found = valueOf(access.searchVideoTranscripts('toes'));
    expect(found.items.map((item) => [item.video.title, item.text]))
      .toEqual([['New', 'Your toe.'], ['Old', 'Point your toes.'], ['New', 'Toes!'], ['Old', 'Toes again.']]);
    expect(found.total).toBe(4);
    expect(valueOf(access.searchVideoTranscripts('elbow'))).toEqual({ items: [], total: 0 });

    access.transcripts.set(1, lines(...Array.from({ length: 30 }, () => 'Toes.')));
    const many = valueOf(access.searchVideoTranscripts('toes'));
    expect([many.items.length, many.total]).toEqual([20, 32]);

    for (const text of [' ', '?!', 'a'.repeat(101)]) {
      const refusal = refusalOf(access.searchVideoTranscripts(text));
      expect([refusal.status, refusal.error.field]).withContext(text).toEqual([400, 'q']);
    }
  });

  it('says how a video plays', () => {
    const access = new MockVideoAccess({
      videos: [
        { id: 1, source_url: 'https://youtu.be/dQw4w9WgXcQ' },
        { id: 2, source_url: 'https://cdn.example.com/tour.mp4' },
        { id: 3, source_url: '' },
      ],
    });
    expect(valueOf(access.getVideo(1)).playback)
      .toEqual({ kind: 'youtube', youtube_id: 'dQw4w9WgXcQ', url: null, mime_type: null });
    expect(valueOf(access.getVideo(2)).playback.kind).toBe('file');
    expect(valueOf(access.getVideo(3)).playback.kind).toBe('none');
  });

  it('takes every video file the form takes, and plays it', () => {
    const access = new MockVideoAccess();
    const files: [string, string][] = [
      ['tour.mp4', 'video/mp4'],
      ['tour.mp4?v=2', 'video/mp4'],
      ['tour.mp4?v=20261223', 'video/mp4'],
      ['tour.webm', 'video/webm'],
      ['tour.ogg', 'video/ogg'],
      ['tour.ogv', 'video/ogg'],
    ];
    for (const [file, mimeType] of files) {
      const url = `https://cdn.example.com/${file}`;
      const id = valueOf(access.createVideo({ ...INPUT, source_url: url }));
      expect(id).withContext(file).toBeDefined();
      expect(valueOf(access.getVideo(id)).playback).withContext(file)
        .toEqual({ kind: 'file', youtube_id: null, url, mime_type: mimeType });
    }
  });

  it('creates, changes and deletes', () => {
    const access = new MockVideoAccess();
    const id = valueOf(access.createVideo(INPUT));
    access.updateVideo(id, { ...INPUT, title: ' Heel Hooks ', visibility: 'permission', permission_ids: [4] }).subscribe();
    const [saved] = valueOf(access.listManagedVideos());
    expect(saved.id).toBe(id);
    expect(saved.title).toBe('Heel Hooks');
    expect(saved.permission_ids).toEqual([4]);

    access.deleteVideo(id).subscribe();
    expect(valueOf(access.listManagedVideos())).toEqual([]);
    expect(refusalOf(access.deleteVideo(id)).status).toBe(404);
    expect(refusalOf(access.updateVideo(id, INPUT)).status).toBe(404);
  });

  it('refuses what the server refuses, naming the field', () => {
    const access = new MockVideoAccess();
    const cases: [Partial<VideoInput>, string][] = [
      [{ title: '  ' }, 'title'],
      [{ source_url: 'https://example.com/video' }, 'source_url'],
      [{ visibility: 'permission' }, 'permission_ids'],
      [{ visibility: 'public', permission_ids: [4] }, 'permission_ids'],
    ];
    for (const [change, field] of cases) {
      const refusal = refusalOf(access.createVideo({ ...INPUT, ...change }));
      expect(refusal.status).withContext(field).toBe(400);
      expect(refusal.error.field).toBe(field);
    }
    expect(access.videos).toEqual([]);
  });

  it('answers a share token once, and opens the video with it until it is turned off', () => {
    const access = new MockVideoAccess({ videos: [{ id: 1, title: 'Foot Locks', visibility: 'link' }] });
    const { id, token } = valueOf(access.createVideoShareLink(1, 30));
    expect(valueOf(access.getVideoByShare(token)).title).toBe('Foot Locks');
    expect(JSON.stringify(valueOf(access.listVideoShareLinks(1)))).not.toContain(token);

    access.revokeVideoShareLink(id).subscribe();
    expect(valueOf(access.listVideoShareLinks(1))[0].revoked_at).not.toBeNull();
    expect(refusalOf(access.getVideoByShare(token))).toEqual(refusalOf(access.getVideoByShare('unknown')));
    expect(refusalOf(access.revokeVideoShareLink(99)).status).toBe(404);
  });

  it('expires a link after its days, and never with 0', () => {
    jasmine.clock().install();
    try {
      jasmine.clock().mockDate(new Date(2026, 0, 1));
      const access = new MockVideoAccess({ videos: [{ id: 1 }] });
      const week = valueOf(access.createVideoShareLink(1, 7)).token;
      const always = valueOf(access.createVideoShareLink(1, 0)).token;
      jasmine.clock().mockDate(new Date(2026, 0, 9));
      expect(refusalOf(access.getVideoByShare(week)).status).toBe(404);
      expect(valueOf(access.getVideoByShare(always)).id).toBe(1);
      expect(refusalOf(access.createVideoShareLink(1, 3651)).error.field).toBe('expires_in_days');
      expect(refusalOf(access.createVideoShareLink(9, 7)).status).toBe(404);
      expect(refusalOf(access.listVideoShareLinks(9)).status).toBe(404);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('gives no video through a link while it is a draft or only for managers', () => {
    const access = new MockVideoAccess({ videos: [{ id: 1, status: 'draft' }] });
    const { token } = valueOf(access.createVideoShareLink(1, 0));
    expect(refusalOf(access.getVideoByShare(token)).status).toBe(404);
    access.videos[0].status = 'ready';
    expect(valueOf(access.getVideoByShare(token)).id).toBe(1);
    access.videos[0].visibility = 'private';
    expect(refusalOf(access.getVideoByShare(token)).status).toBe(404);
  });

  it('fails the next call, once, when told to', () => {
    const access = new MockVideoAccess();
    access.failNextWith = { status: 500 };
    expect(refusalOf(access.listVideos(1, 20)).status).toBe(500);
    expect(valueOf(access.listVideos(1, 20)).total).toBe(0);
  });

  it('is wired by provideHonuwareAccessMock and captured with the others', () => {
    let captured: HonuwareAccessMocks | undefined;
    TestBed.configureTestingModule({
      providers: [provideHonuwareAccessMock({ video: { videos: [{ title: 'Foot Locks' }] } }, (m) => (captured = m))],
    });
    expect(captured?.video.videos[0].title).toBe('Foot Locks');
    expect(TestBed.inject(HONUWARE_VIDEO_ACCESS)).toBe(captured!.video);
  });
});

describe('MockVideoAccess chapters', () => {
  it('gives them with the video, with the name of their kind', () => {
    const access = new MockVideoAccess({
      videos: [{ id: 1 }, { id: 2 }], chapters: { 1: [{ start_ms: 0, title: 'Hello' }, { start_ms: 5000, title: 'Entry', kind_id: 3 }] },
    });
    expect(valueOf(access.getVideo(1)).chapters).toEqual([
      { start_ms: 0, title: 'Hello', kind_id: null, kind: null, icon: null },
      { start_ms: 5000, title: 'Entry', kind_id: 3, kind: 'Demo', icon: '' },
    ]);
    expect(valueOf(access.getVideo(2)).chapters).toEqual([]);
    expect(valueOf(access.listVideoChapterKinds()).map(({ name }) => name))
      .toEqual(['Explanation', 'Breakdown', 'Demo', 'Practice', 'Q&A']);
  });

  it("replaces them with the server's checks, and keeps the old ones when it refuses", () => {
    const access = new MockVideoAccess({ videos: [{ id: 1, duration_ms: 10_000 }] });
    const chapter = (start_ms: number, title = 'Entry', kind_id: number | null = null) => ({ start_ms, title, kind_id });
    access.saveVideoChapters(1, [chapter(0, ' Hello '), chapter(5000)]);
    const fieldOf = (...chapters: ReturnType<typeof chapter>[]) => refusalOf(access.saveVideoChapters(1, chapters)).error.field;
    expect(fieldOf(chapter(-1))).toBe('chapters[0].start_ms');
    expect(fieldOf(chapter(5), chapter(5))).toBe('chapters[1].start_ms');
    expect(fieldOf(chapter(10_000))).toBe('chapters[0].start_ms');
    expect(fieldOf(chapter(0, ' '))).toBe('chapters[0].title');
    expect(fieldOf(chapter(0, 'Entry', 99))).toBe('chapters');
    expect(refusalOf(access.saveVideoChapters(9, [])).status).toBe(404);
    expect(valueOf(access.getVideo(1)).chapters.map(({ title }) => title)).toEqual(['Hello', 'Entry']);
  });

  it('opens every video for a manager, drafts too', () => {
    const videos = [{ id: 1, status: 'draft' as const }];
    expect(refusalOf(new MockVideoAccess({ videos }).getVideo(1)).status).toBe(404);
    expect(valueOf(new MockVideoAccess({ videos, isManager: true }).getVideo(1)).id).toBe(1);
  });
});

describe('MockVideoAccess, finding videos', () => {
  const JENN = { person_id: 3, name: 'Jenn Bruyer' };
  const PJ = { person_id: 4, name: 'PJ Perry' };
  const ROPE = { id: 1, name: 'Rope' };
  const FABRIC = { id: 2, name: 'Fabric' };
  const HANDSTAND = { id: 7, name: 'Handstand' };
  const BEGINNER = { id: 8, name: 'Beginner Handstand Progression' };
  const on = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day, 12) * 1000;

  function library(options: ConstructorParameters<typeof MockVideoAccess>[0] = {}): MockVideoAccess {
    return new MockVideoAccess({
      videos: [
        { id: 1, title: 'Rope One', instructors: [JENN], category: ROPE, tags: [HANDSTAND, BEGINNER], added_at: on(2026, 3, 14) },
        { id: 2, title: 'Fabric One', instructors: [JENN, PJ], category: FABRIC, tags: [HANDSTAND], added_at: on(2026, 3, 20) },
        { id: 3, title: 'Rope Two', instructors: [PJ], category: ROPE, tags: [HANDSTAND, BEGINNER], added_at: on(2025, 11, 2) },
        { id: 4, title: 'Plain', added_at: on(2024, 1, 5) },
        { id: 5, title: 'Secret', visibility: 'private', instructors: [{ person_id: 9, name: 'Hidden Teacher' }], tags: [{ id: 9, name: 'Secret Tag' }] },
        { id: 6, title: 'Draft', status: 'draft', category: { id: 3, name: 'Drafts' } },
      ],
      ...options,
    });
  }
  const ids = (page: { items: { id: number }[] }) => page.items.map((video) => video.id);

  it('gives the next filter\'s groups with their counts, a video under each group it belongs to', () => {
    const access = library();
    expect(valueOf(access.listVideoLibraryGroups({ stack: 'instructor:3,4;category:1,2' }))).toEqual({
      kind: 'instructor', groups: [{ id: 3, name: 'Jenn Bruyer', count: 2 }, { id: 4, name: 'PJ Perry', count: 2 }],
    });
    expect(valueOf(access.listVideoLibraryGroups({ stack: 'instructor:3,4;category:1,2', open: '4' })).groups)
      .toEqual([{ id: 1, name: 'Rope', count: 1 }, { id: 2, name: 'Fabric', count: 1 }]);
    // A chosen group with no videos is left out.
    expect(valueOf(access.listVideoLibraryGroups({ stack: 'tag:8;category:1,2', open: '8' })).groups)
      .toEqual([{ id: 1, name: 'Rope', count: 2 }]);
  });

  it('gives years, then months, then days, newest first, once every filter is opened', () => {
    const access = library();
    expect(valueOf(access.listVideoLibraryGroups({}))).toEqual({
      kind: 'year', groups: [{ id: 2026, name: '2026', count: 2 }, { id: 2025, name: '2025', count: 1 }, { id: 2024, name: '2024', count: 1 }],
    });
    expect(valueOf(access.listVideoLibraryGroups({ year: 2026 }))).toEqual({ kind: 'month', groups: [{ id: 3, name: '3', count: 2 }] });
    expect(valueOf(access.listVideoLibraryGroups({ year: 2026, month: 3 })).groups.map((group) => group.id)).toEqual([20, 14]);
    expect(valueOf(access.listVideoLibraryGroups({ stack: 'instructor:3,4', open: '4' })).groups.map((group) => group.id)).toEqual([2026, 2025]);
    expect(refusalOf(access.listVideoLibraryGroups({ year: 2026, month: 3, day: 14 })).error.field).toBe('day');
  });

  it('lists a page of what the question leaves, newest first, or in the last ordered tag\'s order', () => {
    const access = library({ tagOrders: { 8: [3, 1] } });
    expect(ids(valueOf(access.listVideoLibraryVideos({}, 1, 20)))).toEqual([2, 1, 3, 4]);
    expect(valueOf(access.listVideoLibraryVideos({}, 2, 3))).toEqual(jasmine.objectContaining({ total: 4 }));
    expect(ids(valueOf(access.listVideoLibraryVideos({}, 2, 3)))).toEqual([4]);
    expect(ids(valueOf(access.listVideoLibraryVideos({ stack: 'instructor:3,4;category:1,2', open: '3;2' }, 1, 20)))).toEqual([2]);
    expect(ids(valueOf(access.listVideoLibraryVideos({ stack: 'tag:7;tag:8' }, 1, 20)))).toEqual([3, 1]);
    expect(ids(valueOf(access.listVideoLibraryVideos({ stack: 'tag:7' }, 1, 20)))).toEqual([2, 1, 3]);
    expect(ids(valueOf(access.listVideoLibraryVideos({ year: 2026, month: 3, day: 14 }, 1, 20)))).toEqual([1]);
    expect(ids(valueOf(access.listVideoLibraryVideos({ search: 'pj rope' }, 1, 20)))).toEqual([3]);
    expect(valueOf(access.listVideoLibraryVideos({}, 1, 20)).items[0]).toEqual(jasmine.objectContaining({
      instructors: [JENN, PJ], category: FABRIC, tags: [HANDSTAND], added_at: on(2026, 3, 20), saved: false, finished: false, position_ms: 0,
    }));
    expect(refusalOf(access.listVideoLibraryVideos({}, 0, 20)).error.field).toBe('page');
  });

  it('narrows to new videos, and to those the viewer has not finished', () => {
    const access = library({ watched: { 1: { finished: true }, 2: { position_ms: 5000 } } });
    access.videos.find((video) => video.id === 4)!.added_at = Date.now() * 1000;
    expect(ids(valueOf(access.listVideoLibraryVideos({ stack: 'new' }, 1, 20)))).toEqual([4]);
    expect(ids(valueOf(access.listVideoLibraryVideos({ stack: 'unwatched' }, 1, 20)))).toEqual([4, 2, 3]);
    access.viewerPersonId = null;
    expect(valueOf(access.listVideoLibraryVideos({ stack: 'unwatched' }, 1, 20)).total).toBe(4);
    expect(valueOf(access.listVideoLibraryVideos({}, 1, 1)).items[0].saved).toBeUndefined();
  });

  it('narrows to what the viewer saved and may still watch, and the groups and suggestions with it', () => {
    const access = library({ saved: [1, 3, 5, 6] });
    expect(ids(valueOf(access.listVideoLibraryVideos({ stack: 'saved' }, 1, 20)))).toEqual([1, 3]);
    expect(ids(valueOf(access.listVideoLibraryVideos({ stack: 'instructor:4;saved' }, 1, 20)))).toEqual([3]);
    expect(valueOf(access.listVideoLibraryGroups({ stack: 'saved;instructor:3,4' })).groups)
      .toEqual([{ id: 3, name: 'Jenn Bruyer', count: 1 }, { id: 4, name: 'PJ Perry', count: 1 }]);
    expect(valueOf(access.listVideoLibrarySuggestions({ stack: 'saved' }, 'category', '', 10)))
      .toEqual({ items: [{ ...ROPE, count: 2 }], total: 1 });
    access.unsaveVideo(3).subscribe();
    expect(ids(valueOf(access.listVideoLibraryVideos({ stack: 'saved' }, 1, 20)))).toEqual([1]);
    expect(refusalOf(access.listVideoLibraryVideos({ stack: 'saved:1' }, 1, 20)).error.detail).toBe('The saved filter takes no choices.');
    // Signed out, it narrows nothing.
    access.viewerPersonId = null;
    expect(valueOf(access.listVideoLibraryVideos({ stack: 'saved' }, 1, 20)).total).toBe(4);
  });

  it('suggests what the filters before leave, with how many there are in all', () => {
    const access = library();
    expect(valueOf(access.listVideoLibrarySuggestions({}, 'instructor', '', 10))).toEqual({
      items: [{ id: 3, name: 'Jenn Bruyer', count: 2 }, { id: 4, name: 'PJ Perry', count: 2 }], total: 2,
    });
    expect(valueOf(access.listVideoLibrarySuggestions({ stack: 'tag:7' }, 'tag', '', 10)).items).toEqual([{ ...BEGINNER, count: 2 }]);
    expect(valueOf(access.listVideoLibrarySuggestions({ stack: 'category:2' }, 'tag', 'hand', 10))).toEqual({
      items: [{ ...HANDSTAND, count: 1 }], total: 1,
    });
    expect(refusalOf(access.listVideoLibrarySuggestions({}, 'year' as 'tag', '', 10)).error.field).toBe('kind');
    expect(refusalOf(access.listVideoLibrarySuggestions({}, 'tag', '', 51)).error.field).toBe('limit');
  });

  it('never tells of a video the viewer may not watch: no group, count, suggestion or ID', () => {
    const access = library();
    expect(valueOf(access.listVideoLibrarySuggestions({}, 'instructor', 'hidden', 10)).items).toEqual([]);
    expect(valueOf(access.listVideoLibrarySuggestions({}, 'tag', '', 10)).total).toBe(2);
    expect(valueOf(access.listVideoLibrarySuggestions({}, 'category', '', 10)).total).toBe(2);
    // Answered as an ID that doesn't exist is.
    expect(refusalOf(access.listVideoLibraryGroups({ stack: 'tag:9' })).error)
      .toEqual(jasmine.objectContaining({ field: 'stack', detail: 'There is no tag 9.' }));
    expect(refusalOf(access.listVideoLibraryGroups({ stack: 'tag:999' })).error.detail).toBe('There is no tag 999.');
    expect(refusalOf(access.listVideoLibraryVideos({ stack: 'category:3' }, 1, 20)).error.detail).toBe('There is no category 3.');
  });

  it('refuses a question the server would, naming the part', () => {
    const access = library();
    const field = (query: Parameters<MockVideoAccess['listVideoLibraryGroups']>[0]) =>
      refusalOf(access.listVideoLibraryGroups(query)).error.field;
    expect(field({ stack: 'colour:1' })).toBe('stack');
    expect(refusalOf(access.listVideoLibraryGroups({ stack: 'colour:1' })).error.detail)
      .toBe('A filter is instructor, category, tag, new, unwatched or saved, and "colour" is none of them.');
    expect(field({ stack: 'tag:x' })).toBe('stack');
    expect(field({ stack: 'tag' })).toBe('stack');
    expect(field({ stack: 'new:1' })).toBe('stack');
    expect(field({ stack: 'tag:7;tag:7;tag:7;tag:7;tag:7;tag:7;tag:7' })).toBe('stack');
    expect(field({ stack: 'tag:7', open: '8' })).toBe('open');
    expect(field({ open: '7' })).toBe('open');
    expect(field({ month: 3 })).toBe('month');
    expect(field({ year: 2026, day: 3 })).toBe('day');
    expect(field({ year: 2026, month: 2, day: 30 })).toBe('day');
    expect(field({ search: 'x'.repeat(101) })).toBe('search');
  });

  it('keeps how far the viewer got, finished at 90 percent or by Mark as watched', () => {
    const access = library();
    expect(valueOf(access.saveVideoProgress(1, 30000, 100000))).toEqual({ id: 1, finished: false, position_ms: 30000 });
    expect(ids({ items: valueOf(access.listContinueWatching()) })).toEqual([1]);
    expect(valueOf(access.saveVideoProgress(1, 90000, 100000)).finished).toBeTrue();
    // Watching again moves the position and leaves it finished.
    expect(valueOf(access.saveVideoProgress(1, 1000, 100000))).toEqual({ id: 1, finished: true, position_ms: 1000 });
    expect(valueOf(access.listContinueWatching())).toEqual([]);
    expect(valueOf(access.markVideoWatched(1, false)).finished).toBeFalse();
    expect(valueOf(access.markVideoWatched(2, true))).toEqual({ id: 2, finished: true, position_ms: 0 });
    valueOf(access.saveVideoProgress(3, 2000));
    expect(ids({ items: valueOf(access.listContinueWatching()) })).toEqual([3, 1]);
    expect(refusalOf(access.saveVideoProgress(5, 1000)).status).toBe(404);
    expect(refusalOf(access.saveVideoProgress(1, -1)).error.field).toBe('position_ms');
  });

  it('keeps nothing for a visitor', () => {
    const access = library({ viewerPersonId: null });
    for (const call of [
      access.saveVideoProgress(1, 1000), access.markVideoWatched(1, true), access.saveVideo(1), access.unsaveVideo(1),
      access.listSavedVideos(), access.listSavedVideoViews(), access.saveVideoView({ name: 'Rope', stack: '', search: '' }),
      access.deleteVideoView(1),
    ]) {
      expect(refusalOf(call).status).toBe(401);
    }
    expect(valueOf(access.listContinueWatching())).toEqual([]);
    expect(access.watches.size).toBe(0);
  });

  it('gives what follows a video in a tag\'s order, skipping what the viewer may not watch', () => {
    const access = library({ tagOrders: { 8: [1, 5, 3], 7: [2, 1] } });
    access.videos.find((video) => video.id === 5)!.tags.push({ ...BEGINNER });
    const next = valueOf(access.listNextVideos(1));
    expect(next.map((item) => [item.tag.name, item.video?.id ?? null])).toEqual([['Handstand', null], ['Beginner Handstand Progression', 3]]);
    expect(valueOf(access.listNextVideos(1, 8)).map((item) => item.video?.id)).toEqual([3]);
    expect(valueOf(access.listNextVideos(4))).toEqual([]);
    expect(refusalOf(access.listNextVideos(5)).status).toBe(404);
  });

  it('saves videos and named views', () => {
    const access = library({ saved: [4] });
    valueOf(access.saveVideo(1));
    expect(ids({ items: valueOf(access.listSavedVideos()) })).toEqual([1, 4]);
    expect(valueOf(access.listSavedVideos())[0].saved).toBeTrue();
    valueOf(access.unsaveVideo(4));
    expect(ids({ items: valueOf(access.listSavedVideos()) })).toEqual([1]);
    expect(refusalOf(access.saveVideo(5)).status).toBe(404);

    const id = valueOf(access.saveVideoView({ name: ' Rope ', stack: 'category:1', search: 'knot' }));
    expect(valueOf(access.listSavedVideoViews())).toEqual([{ id, name: 'Rope', stack: 'category:1', search: 'knot' }]);
    expect(refusalOf(access.saveVideoView({ name: 'rope', stack: '', search: '' })).error.field).toBe('name');
    expect(refusalOf(access.saveVideoView({ name: '', stack: '', search: '' })).error.field).toBe('name');
    expect(refusalOf(access.saveVideoView({ name: 'Bad', stack: 'colour', search: '' })).error.field).toBe('stack');
    expect(valueOf(access.saveVideoView({ id, name: 'Ropes', stack: 'category:1', search: '' }))).toBe(id);
    expect(valueOf(access.listSavedVideoViews())[0].name).toBe('Ropes');
    expect(refusalOf(access.saveVideoView({ id: 999, name: 'x', stack: '', search: '' })).status).toBe(404);
    valueOf(access.deleteVideoView(id));
    expect(valueOf(access.listSavedVideoViews())).toEqual([]);
    expect(refusalOf(access.deleteVideoView(id)).status).toBe(404);
  });

  it('manages categories, and refuses to delete one in use', () => {
    const access = library({ categories: ['Yoga'] });
    expect(valueOf(access.listVideoCategories()).map((category) => [category.name, category.video_count]))
      .toEqual([['Yoga', 0], ['Rope', 2], ['Fabric', 1], ['Drafts', 1]]);
    const yoga = valueOf(access.listVideoCategories())[0].id;
    const added = valueOf(access.saveVideoCategory(' Strength '));
    expect(refusalOf(access.saveVideoCategory('strength')).error.field).toBe('name');
    expect(refusalOf(access.saveVideoCategory(' ')).error.field).toBe('name');
    expect(refusalOf(access.saveVideoCategory('x', 999)).status).toBe(404);
    valueOf(access.saveVideoCategory('Ropes', 1));
    expect(valueOf(access.getVideo(1)).category).toEqual({ id: 1, name: 'Ropes' });
    expect(refusalOf(access.reorderVideoCategories([1, 2])).status).toBe(409);
    valueOf(access.reorderVideoCategories([added, 3, 2, 1, yoga]));
    expect(valueOf(access.listVideoCategories()).map((category) => category.name)).toEqual(['Strength', 'Drafts', 'Fabric', 'Ropes', 'Yoga']);
    expect(refusalOf(access.deleteVideoCategory(1))).toEqual(jasmine.objectContaining({
      status: 409, error: jasmine.objectContaining({ detail: '2 videos are in this category. Move them to another first.' }),
    }));
    valueOf(access.deleteVideoCategory(yoga));
    expect(refusalOf(access.deleteVideoCategory(yoga)).status).toBe(404);
  });

  it('renames, merges and deletes tags', () => {
    const access = library({ tagOrders: { 7: [2, 1, 3] } });
    expect(valueOf(access.listVideoTags())).toEqual([
      { id: 8, name: 'Beginner Handstand Progression', video_count: 2, ordered: false },
      { id: 7, name: 'Handstand', video_count: 3, ordered: true },
      { id: 9, name: 'Secret Tag', video_count: 1, ordered: false },
    ]);
    valueOf(access.renameVideoTag(7, 'Handstands'));
    expect(valueOf(access.getVideo(2)).tags).toEqual([{ id: 7, name: 'Handstands' }]);
    expect(refusalOf(access.renameVideoTag(8, 'handstands')).error.detail).toContain('Merge the two instead');
    expect(refusalOf(access.renameVideoTag(999, 'x')).status).toBe(404);
    expect(refusalOf(access.mergeVideoTags(7, 7)).error.field).toBe('into_id');
    // The tag that stays keeps its order; the other's videos come after.
    valueOf(access.mergeVideoTags(9, 7));
    expect(access.tagOrders.get(7)).toEqual([2, 1, 3, 5]);
    expect(valueOf(access.listVideoTags()).map((tag) => tag.name)).toEqual(['Beginner Handstand Progression', 'Handstands']);
    valueOf(access.deleteVideoTag(7));
    expect(valueOf(access.getVideo(1)).tags).toEqual([BEGINNER]);
    expect(refusalOf(access.deleteVideoTag(7)).status).toBe(404);
  });

  it('keeps a tag\'s order whole, and answers the list as it is when one was missed', () => {
    const access = library();
    expect(valueOf(access.listVideoTagVideos(8)).items.map((item) => [item.id, item.position])).toEqual([[3, null], [1, null]]);
    valueOf(access.saveVideoTagOrder(8, [1, 3]));
    expect(valueOf(access.listVideoTagVideos(8))).toEqual({
      tag: BEGINNER,
      items: [
        { id: 1, title: 'Rope One', status: 'ready', hidden: false, position: 1 },
        { id: 3, title: 'Rope Two', status: 'ready', hidden: false, position: 2 },
      ],
    });
    const missed = refusalOf(access.saveVideoTagOrder(8, [1])) as unknown as { status: number; error: { items: { id: number }[] } };
    expect(missed.status).toBe(409);
    expect(missed.error.items.map((item) => item.id)).toEqual([1, 3]);
    valueOf(access.saveVideoTagOrder(8, null));
    expect(valueOf(access.listVideoTags()).find((tag) => tag.id === 8)!.ordered).toBeFalse();
    expect(refusalOf(access.listVideoTagVideos(999)).status).toBe(404);
    expect(refusalOf(access.saveVideoTagOrder(999, [])).status).toBe(404);
  });

  it('files a video by a save, leaving alone what the save leaves out', () => {
    const access = library({ instructorChoices: [{ person_id: 12, name: 'Ada Lake' }] });
    expect(valueOf(access.listVideoInstructorChoices()).map((choice) => choice.name))
      .toEqual(['Ada Lake', 'Hidden Teacher', 'Jenn Bruyer', 'PJ Perry']);
    const id = valueOf(access.createVideo({ ...INPUT, instructor_person_ids: [12], category_id: 2, tag_names: ['handstand', 'Brand New'] }));
    const made = valueOf(access.listManagedVideos()).find((video) => video.id === id)!;
    expect(made.instructors).toEqual([{ person_id: 12, name: 'Ada Lake' }]);
    expect(made.category).toEqual(FABRIC);
    expect(made.tags!.map((tag) => tag.name)).toEqual(['Handstand', 'Brand New']);

    valueOf(access.updateVideo(id, INPUT));
    expect(valueOf(access.listManagedVideos()).find((video) => video.id === id)!.tags!.length).toBe(2);
    // An instructor's save: only what they may change, the rest as it was.
    valueOf(access.updateVideo(id, { title: 'Renamed', description: 'By its teacher.', category_id: null, tag_names: [] }));
    const changed = valueOf(access.listManagedVideos()).find((video) => video.id === id)!;
    expect([changed.title, changed.category, changed.tags, changed.source_url, changed.instructors!.length])
      .toEqual(['Renamed', null, [], INPUT.source_url, 1]);
    expect(refusalOf(access.updateVideo(id, { ...INPUT, category_id: 999 })).error.field).toBe('category_id');
    expect(refusalOf(access.updateVideo(id, { ...INPUT, instructor_person_ids: [999] })).error.field).toBe('instructor_person_ids');
    expect(refusalOf(access.createVideo({ ...INPUT, tag_names: [' '] })).error.field).toBe('tag_names');
  });

  it('forgets a deleted video in a tag\'s order, in what was watched and in what was saved', () => {
    const access = library({ isManager: true, tagOrders: { 8: [3, 1] }, watched: { 1: { position_ms: 5000 } }, saved: [1, 2] });
    access.deleteVideo(1).subscribe();
    expect(access.tagOrders.get(8)).toEqual([3]);
    expect(access.watches.has(1)).toBeFalse();
    expect(access.savedIds).toEqual([2]);
  });

  it('takes a video out of a tag\'s order when it loses the tag', () => {
    const access = library({ isManager: true, tagOrders: { 8: [3, 1] } });
    access.updateVideo(1, { title: 'Rope One', description: '', tag_names: ['Handstand'] }).subscribe();
    expect(access.tagOrders.get(8)).toEqual([3]);
    expect(access.tagOrders.has(7)).toBeFalse();
  });
});
