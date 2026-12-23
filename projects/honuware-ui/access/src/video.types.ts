/** Who may watch a video that is on the site. */
export type VideoVisibility = 'private' | 'link' | 'signed_in' | 'permission' | 'public';

/** `ready` is on the site; `draft` and `archived` are seen only by managers. */
export type VideoStatus = 'draft' | 'ready' | 'archived';

/**
 * How the server says a video plays. The address or ID was checked there; the
 * player checks it again. A part that `kind` doesn't use is null.
 */
export interface PlaybackDescriptor {
  /** `youtube`, `file`, or `none` when there is nothing to play. A newer server may send others. */
  kind: string;
  youtube_id: string | null;
  url: string | null;
  mime_type: string | null;
}

/** A video in the list of those the caller may watch. */
export interface VideoSummary {
  id: number;
  title: string;
  description: string;
  /** Null when nobody has said how long it is. */
  duration_ms: number | null;
  poster_photo_id: number | null;
  visibility: VideoVisibility;
}

export interface VideoPage {
  items: VideoSummary[];
  total: number;
}

/** One video with what its page needs to play it. */
export interface WatchableVideo extends VideoSummary {
  playback: PlaybackDescriptor;
  /** In order. Empty when it has none. */
  chapters: VideoChapter[];
}

/** A named part of a video, which goes on until the next one starts. */
export interface VideoChapter {
  start_ms: number;
  title: string;
  /** What kind of part it is, such as a demo. All three are null without one. */
  kind_id: number | null;
  kind: string | null;
  /** The name of the kind's icon. */
  icon: string | null;
}

/** A chapter to save. */
export type VideoChapterInput = Pick<VideoChapter, 'start_ms' | 'title' | 'kind_id'>;

export interface VideoChapterKind {
  id: number;
  name: string;
  icon: string;
  sort_order: number;
}

/** A video as someone who manages them sees it. */
export interface ManagedVideo extends VideoSummary {
  status: VideoStatus;
  /** Empty when the stored address no longer checks out. */
  source_url: string;
  permission_ids: number[];
  /** Microseconds since 1970. */
  created_at: number;
  updated_at: number;
}

/** A video to save, whole: the server clears whatever an update leaves out. */
export interface VideoInput {
  title: string;
  description: string;
  source_url: string;
  status: VideoStatus;
  visibility: VideoVisibility;
  /** Only with the `permission` visibility; the server refuses it with any other. */
  permission_ids: number[];
  duration_ms: number | null;
}

/** A share link, without its token: the server keeps only a hash of that. */
export interface VideoShareLink {
  id: number;
  video_id: number;
  /** Microseconds since 1970, or null for a link that always works. */
  expires_at: number | null;
  /** When it was turned off, or null. */
  revoked_at: number | null;
  created_by_person_id: number;
  created_at: number;
}

/** The answer to making a link: the only time its token is ever sent. */
export interface CreatedVideoShareLink {
  id: number;
  token: string;
}
