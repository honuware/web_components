import { Observable } from 'rxjs';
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
  /** An instructor without the managing permission sends an {@link InstructorVideoInput}. */
  updateVideo(videoId: number, video: VideoInput | InstructorVideoInput): Observable<void>;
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

  // --- What is said in the videos.

  /** A video's lines, in order. A null language and no lines for one without a transcript; 404 for one the caller may not watch. */
  getVideoTranscript(videoId: number): Observable<VideoTranscript>;
  /**
   * The lines that have every word of `text`, from the videos the caller may be
   * shown, each video's first line before any video's second. The server keeps a
   * limit on how many it sends. A 400 when there is no word to look for, or too
   * long a text. One that finds nothing is counted by its words, so ask when
   * somebody has finished typing, and not for each letter.
   */
  searchVideoTranscripts(text: string): Observable<VideoTranscriptMatches>;

  // --- Finding videos: the filter stack. Open to visitors, like listVideos, and
  // every group, count and suggestion is of the videos the caller may watch. An
  // unknown filter, ID or date is a 400 whose `field` and `detail` name it.

  /** The groups under those opened so far: the next filter's, or years, months or days. */
  listVideoLibraryGroups(query: VideoLibraryQuery): Observable<VideoLibraryGroups>;
  /** One page of what the question leaves, in a tag's order when the last Tag filter keeps one, then newest first. */
  listVideoLibraryVideos(query: VideoLibraryQuery, page: number, pageSize: number): Observable<VideoPage>;
  /** The choices for one more filter of `kind`, the most used first. `limit` is up to 50. */
  listVideoLibrarySuggestions(
    query: VideoLibraryQuery, kind: VideoLibraryKind, text: string, limit: number,
  ): Observable<VideoLibrarySuggestions>;

  // --- Watched, saved and next. A person's own, which no route shows anyone else.

  /** What the viewer started and didn't finish, last watched first. Empty for a visitor. */
  listContinueWatching(): Observable<VideoSummary[]>;
  /** What follows a video in `tagId`'s order, or in each ordered tag it has. */
  listNextVideos(videoId: number, tagId?: number | null): Observable<VideoNext[]>;
  /** Signed in only (401 otherwise). It counts as finished at 90 percent. */
  saveVideoProgress(videoId: number, positionMs: number, durationMs?: number | null): Observable<VideoProgress>;
  /** **Mark as watched**, and its undo. */
  markVideoWatched(videoId: number, watched: boolean): Observable<VideoProgress>;
  saveVideo(videoId: number): Observable<void>;
  unsaveVideo(videoId: number): Observable<void>;
  listSavedVideos(): Observable<VideoSummary[]>;
  listSavedVideoViews(): Observable<VideoSavedView[]>;
  /** With an `id` it renames that view. Answers the view's ID. */
  saveVideoView(view: { id?: number; name: string; stack: string; search: string }): Observable<number>;
  deleteVideoView(viewId: number): Observable<void>;

  // --- Categories, tags and their order, for whoever manages videos. The two
  // lists are open to an instructor too, counting only videos they may see.

  listVideoCategories(): Observable<VideoCategory[]>;
  /** With an `id` it renames that category. Answers the category's ID. */
  saveVideoCategory(name: string, id?: number): Observable<number>;
  /** Every category's ID, in the new order. */
  reorderVideoCategories(ids: number[]): Observable<void>;
  /** 409 while a video has it. */
  deleteVideoCategory(id: number): Observable<void>;
  listVideoTags(): Observable<VideoTag[]>;
  renameVideoTag(id: number, name: string): Observable<void>;
  /** Puts `id`'s videos under `intoId`, which keeps its order, and deletes `id`. */
  mergeVideoTags(id: number, intoId: number): Observable<void>;
  deleteVideoTag(id: number): Observable<void>;
  /** Who can be chosen as an instructor: the app's say. */
  listVideoInstructorChoices(): Observable<VideoInstructor[]>;
  listVideoTagVideos(tagId: number): Observable<VideoTagVideos>;
  /**
   * The tag's order, whole; null says it keeps none. 409 when it misses a video
   * somebody just added, with the list as it is now in the error's `items`.
   */
  saveVideoTagOrder(tagId: number, videoIds: number[] | null): Observable<void>;
}
