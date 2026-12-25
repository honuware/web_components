import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';

import { Observable } from 'rxjs';

import { HonuwareAccessProxy } from './honuware-access-proxy';
import { VideoInput } from './video.types';

describe('HonuwareAccessProxy', () => {
  let proxy: HonuwareAccessProxy;
  let http: HttpTestingController;

  const emptySchema = { tables: [], root_tables: [], nested_tables: [], display_templates: {}, fk_picker_preload_threshold: 50 };
  const emptyRows = { sortedColumnNames: [], dataTable: [] };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    proxy = TestBed.inject(HonuwareAccessProxy);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('serializes requests: the second HTTP call does not fire until the first completes', () => {
    proxy.getDbSchema().subscribe();
    proxy.getTableRows('classes').subscribe();

    // Only the first request is in flight; the second is queued.
    expect(http.match('/api/get_table_rows/classes').length).toBe(0);
    const first = http.expectOne('/api/get_db_schema');

    first.flush(emptySchema);

    // Completing the first releases the second.
    const second = http.expectOne('/api/get_table_rows/classes');
    second.flush(emptyRows);
  });

  it('delegates across all three interfaces (crud + auth + photo) through the one queue', () => {
    let schemaSeen = false;
    proxy.getDbSchema().subscribe(() => (schemaSeen = true));
    proxy.me().subscribe();
    proxy.hasPhoto('classes', 1).subscribe();

    http.expectOne('/api/get_db_schema').flush(emptySchema);
    expect(schemaSeen).toBeTrue();
    http.expectOne('/api/me').flush(null);
    http.expectOne('/api/has_photo/classes/1').flush({ has_photo: false });
  });

  it('queues every video call, in the order it was asked', () => {
    const input: VideoInput = {
      title: 'Foot Locks', description: '', source_url: 'https://youtu.be/dQw4w9WgXcQ',
      status: 'ready', visibility: 'public', permission_ids: [], duration_ms: null,
    };
    const calls: [Observable<unknown>, string, object][] = [
      [proxy.listVideos(1, 20), '/api/videos?page=1&page_size=20', { items: [], total: 0 }],
      [proxy.getVideo(3), '/api/video/3', {}],
      [proxy.getVideoByShare('t'), '/api/video_by_share', {}],
      [proxy.listManagedVideos(), '/api/manage_videos', { items: [] }],
      [proxy.createVideo(input), '/api/video_create', { id: 3 }],
      [proxy.updateVideo(3, input), '/api/video_update', { id: 3 }],
      [proxy.deleteVideo(3), '/api/video_delete', { id: 3 }],
      [proxy.listVideoShareLinks(3), '/api/video_share_links/3', { items: [] }],
      [proxy.createVideoShareLink(3, 30), '/api/video_share_link_create', { id: 1, token: 't' }],
      [proxy.revokeVideoShareLink(1), '/api/video_share_link_revoke', { id: 1 }],
      [proxy.saveVideoChapters(3, []), '/api/video_chapters_save', { id: 3 }],
      [proxy.listVideoChapterKinds(), '/api/video_chapter_kinds', { items: [] }],
      [proxy.getVideoTranscript(3), '/api/video_transcript?video_id=3', { video_id: 3, language: null, lines: [] }],
      [proxy.searchVideoTranscripts('hip'), '/api/video_transcript_search?q=hip', { items: [], total: 0 }],
      [proxy.listVideoLibraryGroups({ stack: 'new' }), '/api/video_library_groups?stack=new', { kind: 'year', groups: [] }],
      [proxy.listVideoLibraryVideos({}, 1, 20), '/api/video_library_videos?page=1&page_size=20', { items: [], total: 0 }],
      [proxy.listVideoLibrarySuggestions({}, 'tag', '', 10), '/api/video_library_suggestions?kind=tag&limit=10', { items: [], total: 0 }],
      [proxy.listContinueWatching(), '/api/video_library_continue', { items: [] }],
      [proxy.listNextVideos(3), '/api/video_library_next?video_id=3', { items: [] }],
      [proxy.saveVideoProgress(3, 1000), '/api/video_progress', { id: 3 }],
      [proxy.markVideoWatched(3, true), '/api/video_progress', { id: 3 }],
      [proxy.saveVideo(3), '/api/video_save', { id: 3 }],
      [proxy.unsaveVideo(3), '/api/video_unsave', { id: 3 }],
      [proxy.listSavedVideos(), '/api/video_saved', { items: [] }],
      [proxy.listSavedVideoViews(), '/api/video_saved_views', { items: [] }],
      [proxy.saveVideoView({ name: 'Rope', stack: '', search: '' }), '/api/video_saved_view_save', { id: 1 }],
      [proxy.deleteVideoView(1), '/api/video_saved_view_delete', { id: 1 }],
      [proxy.listVideoCategories(), '/api/video_categories', { items: [] }],
      [proxy.saveVideoCategory('Rope'), '/api/video_category_save', { id: 1 }],
      [proxy.reorderVideoCategories([1]), '/api/video_categories_reorder', {}],
      [proxy.deleteVideoCategory(1), '/api/video_category_delete', { id: 1 }],
      [proxy.listVideoTags(), '/api/video_tags', { items: [] }],
      [proxy.renameVideoTag(1, 'Flow'), '/api/video_tag_rename', { id: 1 }],
      [proxy.mergeVideoTags(1, 2), '/api/video_tag_merge', { id: 2 }],
      [proxy.deleteVideoTag(2), '/api/video_tag_delete', { id: 2 }],
      [proxy.listVideoInstructorChoices(), '/api/video_instructor_choices', { items: [] }],
      [proxy.listVideoTagVideos(2), '/api/video_tag_videos/2', { tag: { id: 2, name: 'Flow' }, items: [] }],
      [proxy.saveVideoTagOrder(2, [3]), '/api/video_tag_order_save', { id: 2 }],
    ];
    let answered = 0;
    for (const [call] of calls) {
      call.subscribe(() => answered++);
    }
    for (const [, url, answer] of calls) {
      // expectOne would find a second match if two had gone out together, and
      // verify() after each test would find one that went out early.
      http.expectOne(url).flush(answer);
    }
    expect(answered).toBe(calls.length);
  });

  it('queues the forgot- and reset-password calls like every other', () => {
    proxy.forgotPassword('a@b.c').subscribe();
    proxy.resetPassword('a@b.c', 's', 'pw').subscribe();

    expect(http.match('/api/reset_password').length).toBe(0);
    http.expectOne('/api/forgot_password').flush(null);
    const reset = http.expectOne('/api/reset_password');
    expect(reset.request.body).toEqual({ email: 'a@b.c', secret: 's', new_password: 'pw' });
    reset.flush(null);
  });

  it('queues the question for the password rules', () => {
    let minLength = 0;
    proxy.me().subscribe();
    proxy.passwordRules().subscribe((rules) => (minLength = rules.min_length));

    expect(http.match('/api/password_rules').length).toBe(0);
    http.expectOne('/api/me').flush(null);
    http.expectOne('/api/password_rules')
      .flush({ min_length: 15, max_length: 128, require_mix: false, check_leaked: true });
    expect(minLength).toBe(15);
  });

  it('enqueue runs a call from outside in the same queue', () => {
    let started = false;
    let answer = '';
    proxy.getDbSchema().subscribe();
    proxy.enqueue(() => {
      started = true;
      return of('done');
    }).subscribe((value) => (answer = value));

    expect(started).toBeFalse();
    http.expectOne('/api/get_db_schema').flush(emptySchema);
    expect(answer).toBe('done');
  });
});
