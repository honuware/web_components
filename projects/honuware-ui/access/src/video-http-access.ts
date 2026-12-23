import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { HONUWARE_API_BASE } from './api-base';
import { VideoAccess } from './video-access';
import {
  CreatedVideoShareLink,
  ManagedVideo,
  VideoChapterInput,
  VideoChapterKind,
  VideoInput,
  VideoPage,
  VideoShareLink,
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

  updateVideo(videoId: number, video: VideoInput): Observable<void> {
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

  private post<T>(route: string, body: unknown): Observable<T> {
    return this.http.post<T>(`${this.base}/${route}`, body, { withCredentials: true });
  }
}
