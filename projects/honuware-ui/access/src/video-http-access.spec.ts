import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';

import { HONUWARE_VIDEO_ACCESS, provideHonuwareAccess } from './access-tokens';
import { HonuwareAccessProxy } from './honuware-access-proxy';
import { VideoAccess } from './video-access';
import { VideoHttpAccess } from './video-http-access';
import { VideoInput, VideoTranscript, VideoTranscriptMatches } from './video.types';
import TRANSCRIPT from './example_files/video_transcript_answer.json';
import NO_TRANSCRIPT from './example_files/video_transcript_none_answer.json';
import FOUND from './example_files/video_transcript_search_answer.json';
import NOTHING_FOUND from './example_files/video_transcript_search_none_answer.json';

const INPUT: VideoInput = {
  title: 'Foot Locks',
  description: 'Two ways in.',
  source_url: 'https://youtu.be/dQw4w9WgXcQ',
  status: 'ready',
  visibility: 'permission',
  permission_ids: [4, 9],
  duration_ms: 65000,
};

describe('VideoHttpAccess', () => {
  let access: VideoHttpAccess;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    access = TestBed.inject(VideoHttpAccess);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectRequest(method: string, url: string, body: unknown = null): TestRequest {
    const request = http.expectOne(url);
    expect(request.request.method).toBe(method);
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.body).toEqual(body);
    return request;
  }

  it('listVideos GETs the page asked for', () => {
    let total: number | undefined;
    access.listVideos(2, 20).subscribe((page) => (total = page.total));
    expectRequest('GET', '/api/videos?page=2&page_size=20').flush({ items: [], total: 21 });
    expect(total).toBe(21);
  });

  it('getVideo GETs one video by ID', () => {
    let title: string | undefined;
    access.getVideo(7).subscribe((video) => (title = video.title));
    expectRequest('GET', '/api/video/7').flush({ id: 7, title: 'Foot Locks' });
    expect(title).toBe('Foot Locks');
  });

  it('getVideoByShare sends the token in the body, never in the address', () => {
    access.getVideoByShare('a_token-1').subscribe();
    const request = expectRequest('POST', '/api/video_by_share', { token: 'a_token-1' });
    expect(request.request.urlWithParams).not.toContain('a_token-1');
    request.flush({ id: 7 });
  });

  it('listManagedVideos unwraps the items', () => {
    let ids: number[] | undefined;
    access.listManagedVideos().subscribe((videos) => (ids = videos.map((video) => video.id)));
    expectRequest('GET', '/api/manage_videos').flush({ items: [{ id: 3 }, { id: 2 }] });
    expect(ids).toEqual([3, 2]);
  });

  it('createVideo POSTs the whole video and answers its ID', () => {
    let id: number | undefined;
    access.createVideo(INPUT).subscribe((created) => (id = created));
    expectRequest('POST', '/api/video_create', INPUT).flush({ id: 12 });
    expect(id).toBe(12);
  });

  it('updateVideo POSTs the same fields and the ID', () => {
    let done = false;
    access.updateVideo(12, INPUT).subscribe(() => (done = true));
    expectRequest('POST', '/api/video_update', { ...INPUT, id: 12 }).flush({ id: 12 });
    expect(done).toBeTrue();
  });

  it('deleteVideo POSTs the ID', () => {
    let done = false;
    access.deleteVideo(12).subscribe(() => (done = true));
    expectRequest('POST', '/api/video_delete', { id: 12 }).flush({ id: 12 });
    expect(done).toBeTrue();
  });

  it('listVideoShareLinks unwraps the items', () => {
    let count: number | undefined;
    access.listVideoShareLinks(12).subscribe((links) => (count = links.length));
    expectRequest('GET', '/api/video_share_links/12').flush({ items: [{ id: 1 }] });
    expect(count).toBe(1);
  });

  it('createVideoShareLink POSTs the days, with 0 for always', () => {
    let token: string | undefined;
    access.createVideoShareLink(12, 0).subscribe((link) => (token = link.token));
    expectRequest('POST', '/api/video_share_link_create', { video_id: 12, expires_in_days: 0 })
      .flush({ id: 5, token: 'abc' });
    expect(token).toBe('abc');
  });

  it('revokeVideoShareLink POSTs the link ID', () => {
    let done = false;
    access.revokeVideoShareLink(5).subscribe(() => (done = true));
    expectRequest('POST', '/api/video_share_link_revoke', { id: 5 }).flush({ id: 5 });
    expect(done).toBeTrue();
  });

  it('saveVideoChapters POSTs the whole list, and an empty one', () => {
    const chapters = [{ start_ms: 0, title: 'Hello', kind_id: null }, { start_ms: 65000, title: 'Breakdown', kind_id: 2 }];
    let done = 0;
    access.saveVideoChapters(12, chapters).subscribe(() => done++);
    expectRequest('POST', '/api/video_chapters_save', { video_id: 12, chapters }).flush({ id: 12 });
    access.saveVideoChapters(12, []).subscribe(() => done++);
    expectRequest('POST', '/api/video_chapters_save', { video_id: 12, chapters: [] }).flush({ id: 12 });
    expect(done).toBe(2);
  });

  it('listVideoChapterKinds unwraps the items', () => {
    let names: string[] | undefined;
    access.listVideoChapterKinds().subscribe((kinds) => (names = kinds.map((kind) => kind.name)));
    expectRequest('GET', '/api/video_chapter_kinds').flush({ items: [{ id: 1, name: 'Demo' }] });
    expect(names).toEqual(['Demo']);
  });

  it('asks the library with only the parts the question has', () => {
    let kind: string | undefined;
    access.listVideoLibraryGroups({ stack: 'instructor:3,4;new', open: '3', year: 2026, month: null, search: '' })
      .subscribe((answer) => (kind = answer.kind));
    expectRequest('GET', '/api/video_library_groups?stack=instructor:3,4;new&open=3&year=2026')
      .flush({ kind: 'month', groups: [] });
    expect(kind).toBe('month');

    let total: number | undefined;
    access.listVideoLibraryVideos({ search: 'foot locks', year: 2026, month: 3, day: 14 }, 2, 20)
      .subscribe((page) => (total = page.total));
    expectRequest('GET', '/api/video_library_videos?year=2026&month=3&day=14&search=foot%20locks&page=2&page_size=20')
      .flush({ items: [], total: 21 });
    expect(total).toBe(21);

    access.listVideoLibrarySuggestions({ stack: 'tag:7' }, 'tag', 'begin', 10).subscribe();
    expectRequest('GET', '/api/video_library_suggestions?stack=tag:7&kind=tag&text=begin&limit=10').flush({ items: [], total: 0 });
    access.listVideoLibrarySuggestions({}, 'instructor', '', 10).subscribe();
    expectRequest('GET', '/api/video_library_suggestions?kind=instructor&limit=10').flush({ items: [], total: 0 });
  });

  it('asks what to go on with and what comes next', () => {
    let ids: number[] | undefined;
    access.listContinueWatching().subscribe((videos) => (ids = videos.map((video) => video.id)));
    expectRequest('GET', '/api/video_library_continue').flush({ items: [{ id: 4 }] });
    expect(ids).toEqual([4]);

    access.listNextVideos(7, 3).subscribe();
    expectRequest('GET', '/api/video_library_next?video_id=7&tag_id=3').flush({ items: [] });
    access.listNextVideos(7).subscribe();
    expectRequest('GET', '/api/video_library_next?video_id=7').flush({ items: [] });
  });

  it('POSTs the position in whole milliseconds, and Mark as watched without one', () => {
    let finished: boolean | undefined;
    access.saveVideoProgress(7, 65000.4, 120000).subscribe((progress) => (finished = progress.finished));
    expectRequest('POST', '/api/video_progress', { video_id: 7, position_ms: 65000, duration_ms: 120000 })
      .flush({ id: 7, finished: false, position_ms: 65000 });
    expect(finished).toBeFalse();
    access.saveVideoProgress(7, 0).subscribe();
    expectRequest('POST', '/api/video_progress', { video_id: 7, position_ms: 0 }).flush({});
    access.markVideoWatched(7, false).subscribe();
    expectRequest('POST', '/api/video_progress', { video_id: 7, watched: false }).flush({});
  });

  it('saves and unsaves videos and views', () => {
    access.saveVideo(7).subscribe();
    expectRequest('POST', '/api/video_save', { video_id: 7 }).flush({ id: 7 });
    access.unsaveVideo(7).subscribe();
    expectRequest('POST', '/api/video_unsave', { video_id: 7 }).flush({ id: 7 });
    access.listSavedVideos().subscribe();
    expectRequest('GET', '/api/video_saved').flush({ items: [] });
    access.listSavedVideoViews().subscribe();
    expectRequest('GET', '/api/video_saved_views').flush({ items: [] });
    let id: number | undefined;
    access.saveVideoView({ name: 'Rope', stack: 'category:1', search: '' }).subscribe((saved) => (id = saved));
    expectRequest('POST', '/api/video_saved_view_save', { name: 'Rope', stack: 'category:1', search: '' }).flush({ id: 5 });
    expect(id).toBe(5);
    access.deleteVideoView(5).subscribe();
    expectRequest('POST', '/api/video_saved_view_delete', { id: 5 }).flush({ id: 5 });
  });

  it('manages categories', () => {
    let names: string[] | undefined;
    access.listVideoCategories().subscribe((categories) => (names = categories.map((category) => category.name)));
    expectRequest('GET', '/api/video_categories').flush({ items: [{ id: 1, name: 'Rope' }] });
    expect(names).toEqual(['Rope']);
    let id: number | undefined;
    access.saveVideoCategory('Fabric').subscribe((saved) => (id = saved));
    expectRequest('POST', '/api/video_category_save', { name: 'Fabric' }).flush({ id: 2 });
    expect(id).toBe(2);
    access.saveVideoCategory('Silks', 2).subscribe();
    expectRequest('POST', '/api/video_category_save', { id: 2, name: 'Silks' }).flush({ id: 2 });
    access.reorderVideoCategories([2, 1]).subscribe();
    expectRequest('POST', '/api/video_categories_reorder', { ids: [2, 1] }).flush({});
    access.deleteVideoCategory(2).subscribe();
    expectRequest('POST', '/api/video_category_delete', { id: 2 }).flush({ id: 2 });
  });

  it("reads a video's transcript, as the server's example files have it", () => {
    let transcript: VideoTranscript | undefined;
    access.getVideoTranscript(7).subscribe((answer) => (transcript = answer));
    expectRequest('GET', '/api/video_transcript?video_id=7').flush(TRANSCRIPT);
    expect(transcript!.language).toBe('en');
    expect(transcript!.lines.map(({ start_ms, end_ms }) => [start_ms, end_ms])).toEqual([[5200, 9100], [9100, 12640], [65000, 68250]]);
    expect(transcript!.lines[1].text).toBe('It\'s what holds a "handstand" together.');

    access.getVideoTranscript(7).subscribe((answer) => (transcript = answer));
    expectRequest('GET', '/api/video_transcript?video_id=7').flush(NO_TRANSCRIPT);
    expect(transcript).toEqual({ video_id: 7, language: null, lines: [] });
  });

  it("searches what is said, as the server's example files have it", () => {
    let found: VideoTranscriptMatches | undefined;
    access.searchVideoTranscripts('hollow body').subscribe((answer) => (found = answer));
    expectRequest('GET', '/api/video_transcript_search?q=hollow%20body').flush(FOUND);
    expect(found!.total).toBe(2);
    expect(found!.items.map((item) => [item.video.id, item.video.title, item.start_ms, item.language]))
      .toEqual([[7, 'Handstand basics', 5200, 'en'], [7, 'Handstand basics', 65000, 'en']]);

    access.searchVideoTranscripts('a&b=c').subscribe((answer) => (found = answer));
    expectRequest('GET', '/api/video_transcript_search?q=a%26b=c').flush(NOTHING_FOUND);
    expect(found).toEqual({ items: [], total: 0 });
  });

  it('manages tags and their order', () => {
    access.listVideoTags().subscribe();
    expectRequest('GET', '/api/video_tags').flush({ items: [] });
    access.renameVideoTag(3, 'Handstand').subscribe();
    expectRequest('POST', '/api/video_tag_rename', { id: 3, name: 'Handstand' }).flush({ id: 3 });
    access.mergeVideoTags(3, 4).subscribe();
    expectRequest('POST', '/api/video_tag_merge', { id: 3, into_id: 4 }).flush({ id: 4 });
    access.deleteVideoTag(3).subscribe();
    expectRequest('POST', '/api/video_tag_delete', { id: 3 }).flush({ id: 3 });
    let name: string | undefined;
    access.listVideoTagVideos(4).subscribe((answer) => (name = answer.tag.name));
    expectRequest('GET', '/api/video_tag_videos/4').flush({ tag: { id: 4, name: 'Handstand' }, items: [] });
    expect(name).toBe('Handstand');
    access.saveVideoTagOrder(4, [9, 7]).subscribe();
    expectRequest('POST', '/api/video_tag_order_save', { tag_id: 4, video_ids: [9, 7] }).flush({ id: 4 });
    access.saveVideoTagOrder(4, null).subscribe();
    expectRequest('POST', '/api/video_tag_order_save', { tag_id: 4, ordered: false }).flush({ id: 4 });
    let people: number[] | undefined;
    access.listVideoInstructorChoices().subscribe((choices) => (people = choices.map((choice) => choice.person_id)));
    expectRequest('GET', '/api/video_instructor_choices').flush({ items: [{ person_id: 12, name: 'Jenn Bruyer' }] });
    expect(people).toEqual([12]);
  });
});

describe('HONUWARE_VIDEO_ACCESS', () => {
  it('is the request-serializing proxy by default and in http mode', () => {
    for (const providers of [[], [provideHonuwareAccess()]]) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting(), ...providers],
      });
      expect(TestBed.inject(HONUWARE_VIDEO_ACCESS)).toBe(TestBed.inject(HonuwareAccessProxy));
    }
  });

  it('is the supplied implementation in mock mode', () => {
    const video = { tag: 'video' } as unknown as VideoAccess;
    TestBed.configureTestingModule({
      providers: [
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        provideHonuwareAccess({ mode: 'mock', crud: {} as any, auth: {} as any, photo: {} as any, video }),
      ],
    });
    expect(TestBed.inject(HONUWARE_VIDEO_ACCESS)).toBe(video);
  });
});
