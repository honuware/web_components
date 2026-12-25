import { Inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { HONUWARE_API_BASE } from './api-base';
import { SIGNING_OUT_CAN_WAIT } from './signed-out';
import { VideoAccess } from './video-access';
import {
  CreatedVideoShareLink,
  InstructorVideoInput,
  ManagedVideo,
  VideoCategory,
  VideoChapterInput,
  VideoChapterKind,
  VideoInput,
  VideoInstructor,
  VideoLibraryGroups,
  VideoLibraryKind,
  VideoLibraryQuery,
  VideoLibrarySuggestions,
  VideoNext,
  VideoPage,
  VideoProgress,
  VideoSavedView,
  VideoShareLink,
  VideoSummary,
  VideoTag,
  VideoTagVideos,
  VideoTranscript,
  VideoTranscriptMatches,
  WatchableVideo,
} from './video.types';

// Default HttpClient implementation of the video catalog's routes.
@Injectable({ providedIn: 'root' })
export class VideoHttpAccess implements VideoAccess {
  constructor(
    private http: HttpClient,
    @Inject(HONUWARE_API_BASE) private base: string,
  ) {}

  listVideos(page: number, pageSize: number): Observable<VideoPage> {
    return this.http.get<VideoPage>(`${this.base}/videos`, {
      params: { page, page_size: pageSize },
      withCredentials: true,
    });
  }

  getVideo(videoId: number): Observable<WatchableVideo> {
    return this.http.get<WatchableVideo>(`${this.base}/video/${videoId}`, { withCredentials: true });
  }

  // A POST, so the token stays out of the server's logs.
  getVideoByShare(token: string): Observable<WatchableVideo> {
    return this.post<WatchableVideo>('video_by_share', { token });
  }

  listManagedVideos(): Observable<ManagedVideo[]> {
    return this.http
      .get<{ items: ManagedVideo[] }>(`${this.base}/manage_videos`, { withCredentials: true })
      .pipe(map((answer) => answer.items));
  }

  createVideo(video: VideoInput): Observable<number> {
    return this.post<{ id: number }>('video_create', video).pipe(map((answer) => answer.id));
  }

  updateVideo(videoId: number, video: VideoInput | InstructorVideoInput): Observable<void> {
    return this.post('video_update', { ...video, id: videoId }).pipe(map(() => void 0));
  }

  deleteVideo(videoId: number): Observable<void> {
    return this.post('video_delete', { id: videoId }).pipe(map(() => void 0));
  }

  listVideoShareLinks(videoId: number): Observable<VideoShareLink[]> {
    return this.http
      .get<{ items: VideoShareLink[] }>(`${this.base}/video_share_links/${videoId}`, { withCredentials: true })
      .pipe(map((answer) => answer.items));
  }

  createVideoShareLink(videoId: number, expiresInDays: number): Observable<CreatedVideoShareLink> {
    return this.post<CreatedVideoShareLink>('video_share_link_create', {
      video_id: videoId,
      expires_in_days: expiresInDays,
    });
  }

  revokeVideoShareLink(shareLinkId: number): Observable<void> {
    return this.post('video_share_link_revoke', { id: shareLinkId }).pipe(map(() => void 0));
  }

  saveVideoChapters(videoId: number, chapters: VideoChapterInput[]): Observable<void> {
    return this.post('video_chapters_save', { video_id: videoId, chapters }).pipe(map(() => void 0));
  }

  listVideoChapterKinds(): Observable<VideoChapterKind[]> {
    return this.http
      .get<{ items: VideoChapterKind[] }>(`${this.base}/video_chapter_kinds`, { withCredentials: true })
      .pipe(map((answer) => answer.items));
  }

  getVideoTranscript(videoId: number): Observable<VideoTranscript> {
    return this.get<VideoTranscript>('video_transcript', { video_id: videoId });
  }

  searchVideoTranscripts(text: string): Observable<VideoTranscriptMatches> {
    return this.get<VideoTranscriptMatches>('video_transcript_search', { q: text });
  }

  listVideoLibraryGroups(query: VideoLibraryQuery): Observable<VideoLibraryGroups> {
    return this.get<VideoLibraryGroups>('video_library_groups', libraryParams(query));
  }

  listVideoLibraryVideos(query: VideoLibraryQuery, page: number, pageSize: number): Observable<VideoPage> {
    return this.get<VideoPage>('video_library_videos', { ...libraryParams(query), page, page_size: pageSize });
  }

  listVideoLibrarySuggestions(
    query: VideoLibraryQuery, kind: VideoLibraryKind, text: string, limit: number,
  ): Observable<VideoLibrarySuggestions> {
    return this.get<VideoLibrarySuggestions>(
      'video_library_suggestions', { ...libraryParams(query), kind, ...(text ? { text } : {}), limit });
  }

  listContinueWatching(): Observable<VideoSummary[]> {
    return this.items<VideoSummary>('video_library_continue');
  }

  listNextVideos(videoId: number, tagId?: number | null): Observable<VideoNext[]> {
    return this.items<VideoNext>('video_library_next', { video_id: videoId, ...(tagId ? { tag_id: tagId } : {}) });
  }

  saveVideoProgress(videoId: number, positionMs: number, durationMs?: number | null): Observable<VideoProgress> {
    // The page sends this by itself while the video plays, which a session that has ended mustn't stop.
    return this.post<VideoProgress>('video_progress', {
      video_id: videoId, position_ms: Math.round(positionMs), ...(durationMs ? { duration_ms: Math.round(durationMs) } : {}),
    }, new HttpContext().set(SIGNING_OUT_CAN_WAIT, true));
  }

  markVideoWatched(videoId: number, watched: boolean): Observable<VideoProgress> {
    return this.post<VideoProgress>('video_progress', { video_id: videoId, watched });
  }

  saveVideo(videoId: number): Observable<void> {
    return this.post('video_save', { video_id: videoId }).pipe(map(() => void 0));
  }

  unsaveVideo(videoId: number): Observable<void> {
    return this.post('video_unsave', { video_id: videoId }).pipe(map(() => void 0));
  }

  listSavedVideos(): Observable<VideoSummary[]> {
    return this.items<VideoSummary>('video_saved');
  }

  listSavedVideoViews(): Observable<VideoSavedView[]> {
    return this.items<VideoSavedView>('video_saved_views');
  }

  saveVideoView(view: { id?: number; name: string; stack: string; search: string }): Observable<number> {
    return this.post<{ id: number }>('video_saved_view_save', view).pipe(map((answer) => answer.id));
  }

  deleteVideoView(viewId: number): Observable<void> {
    return this.post('video_saved_view_delete', { id: viewId }).pipe(map(() => void 0));
  }

  listVideoCategories(): Observable<VideoCategory[]> {
    return this.items<VideoCategory>('video_categories');
  }

  saveVideoCategory(name: string, id?: number): Observable<number> {
    return this.post<{ id: number }>('video_category_save', id === undefined ? { name } : { id, name })
      .pipe(map((answer) => answer.id));
  }

  reorderVideoCategories(ids: number[]): Observable<void> {
    return this.post('video_categories_reorder', { ids }).pipe(map(() => void 0));
  }

  deleteVideoCategory(id: number): Observable<void> {
    return this.post('video_category_delete', { id }).pipe(map(() => void 0));
  }

  listVideoTags(): Observable<VideoTag[]> {
    return this.items<VideoTag>('video_tags');
  }

  renameVideoTag(id: number, name: string): Observable<void> {
    return this.post('video_tag_rename', { id, name }).pipe(map(() => void 0));
  }

  mergeVideoTags(id: number, intoId: number): Observable<void> {
    return this.post('video_tag_merge', { id, into_id: intoId }).pipe(map(() => void 0));
  }

  deleteVideoTag(id: number): Observable<void> {
    return this.post('video_tag_delete', { id }).pipe(map(() => void 0));
  }

  listVideoInstructorChoices(): Observable<VideoInstructor[]> {
    return this.items<VideoInstructor>('video_instructor_choices');
  }

  listVideoTagVideos(tagId: number): Observable<VideoTagVideos> {
    return this.get<VideoTagVideos>(`video_tag_videos/${tagId}`);
  }

  saveVideoTagOrder(tagId: number, videoIds: number[] | null): Observable<void> {
    return this.post('video_tag_order_save', videoIds === null
      ? { tag_id: tagId, ordered: false } : { tag_id: tagId, video_ids: videoIds }).pipe(map(() => void 0));
  }

  private get<T>(route: string, params: Record<string, string | number> = {}): Observable<T> {
    return this.http.get<T>(`${this.base}/${route}`, { params, withCredentials: true });
  }

  private items<T>(route: string, params: Record<string, string | number> = {}): Observable<T[]> {
    return this.get<{ items: T[] }>(route, params).pipe(map((answer) => answer.items));
  }

  private post<T>(route: string, body: unknown, context?: HttpContext): Observable<T> {
    return this.http.post<T>(`${this.base}/${route}`, body, { withCredentials: true, context });
  }
}

/** Only what the question has: the server reads a missing part as none. */
function libraryParams(query: VideoLibraryQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  for (const name of ['stack', 'open', 'year', 'month', 'day', 'search'] as const) {
    const value = query[name];
    if (value !== undefined && value !== null && value !== '') {
      params[name] = value;
    }
  }
  return params;
}
