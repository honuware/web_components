import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';

import { HONUWARE_VIDEO_ACCESS, provideHonuwareAccess } from './access-tokens';
import { HonuwareAccessProxy } from './honuware-access-proxy';
import { VideoAccess } from './video-access';
import { VideoHttpAccess } from './video-http-access';
import { VideoInput } from './video.types';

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
