import { Observable } from 'rxjs';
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

// The video catalog's routes (honuware_video, which an app opts into on its
// server). The video components inject HONUWARE_VIDEO_ACCESS (see
// access-tokens.ts), never an HTTP client.
//
// Watching: a video the caller may not see answers 404 like one that doesn't
// exist. Managing needs the `manage_videos` permission or an admin.

export interface VideoAccess {
  /** The videos the caller may watch, newest first. Pages start at 1; the server allows 100 a page. */
  listVideos(page: number, pageSize: number): Observable<VideoPage>;
  getVideo(videoId: number): Observable<WatchableVideo>;
  getVideoByShare(token: string): Observable<WatchableVideo>;

  listManagedVideos(): Observable<ManagedVideo[]>;
  /** Answers the new video's ID. */
  createVideo(video: VideoInput): Observable<number>;
  updateVideo(videoId: number, video: VideoInput): Observable<void>;
  deleteVideo(videoId: number): Observable<void>;

  listVideoShareLinks(videoId: number): Observable<VideoShareLink[]>;
  /** `expiresInDays` is up to 3650, and 0 makes a link that always works. */
  createVideoShareLink(videoId: number, expiresInDays: number): Observable<CreatedVideoShareLink>;
  revokeVideoShareLink(shareLinkId: number): Observable<void>;

  /**
   * Puts these in place of all the video's chapters; each has to start later than
   * the one before it, and inside the video. A watched video comes with its own.
   */
  saveVideoChapters(videoId: number, chapters: VideoChapterInput[]): Observable<void>;
  /** The kinds a chapter can be, in the order to offer them. */
  listVideoChapterKinds(): Observable<VideoChapterKind[]>;
}
