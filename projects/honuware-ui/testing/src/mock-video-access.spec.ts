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
