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
  /** How it's filed. A server from before the filter stack sends none of these. */
  instructors?: VideoInstructor[];
  category?: VideoNamedId | null;
  tags?: VideoNamedId[];
  /** Microseconds since 1970, or null for one that was never on the site. */
  added_at?: number | null;
  /** The viewer's own, and only when somebody is signed in. */
  saved?: boolean;
  finished?: boolean;
  position_ms?: number;
}

/** Somebody who teaches in a video: the name the site shows, and nothing else about them. */
export interface VideoInstructor {
  person_id: number;
  name: string;
}

export interface VideoNamedId {
  id: number;
  name: string;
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

/** Something said in a video, and when. Lines may overlap, as a voice-over's do. */
export interface VideoTranscriptLine {
  start_ms: number;
  end_ms: number;
  text: string;
}

/** What is said in a video, in order. */
export interface VideoTranscript {
  video_id: number;
  /** A tag such as `en` or `pt-BR`; null when there are no lines. */
  language: string | null;
  lines: VideoTranscriptLine[];
}

/** A line that a search found, with its video. */
export interface VideoTranscriptMatch extends VideoTranscriptLine {
  language: string;
  video: VideoSummary;
}

export interface VideoTranscriptMatches {
  items: VideoTranscriptMatch[];
  /** How many lines there are altogether, those past the server's limit included. */
  total: number;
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
  /** How it's filed. The server leaves alone whichever of these a save leaves out. */
  instructor_person_ids?: number[];
  /** Null takes it out of its category. */
  category_id?: number | null;
  /** A name that no tag has yet makes one. */
  tag_names?: string[];
}

/**
 * What an instructor without the managing permission may save of a video they're
 * in. The server keeps everything else as it is.
 */
export type InstructorVideoInput = Pick<VideoInput, 'title' | 'description' | 'category_id' | 'tag_names'>;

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

/** The kinds of filter that make groups. */
export type VideoLibraryKind = 'instructor' | 'category' | 'tag';

/**
 * A question to the library, as the routes take it. `stack` is the filters from
 * left to right, `instructor:3,4;category:1,2;tag:7;new;unwatched;saved`; `open` is
 * the group opened in each Instructor, Category or Tag filter so far, `3;1`. A day
 * needs its month, and a month its year.
 */
export interface VideoLibraryQuery {
  stack?: string;
  open?: string;
  year?: number | null;
  month?: number | null;
  day?: number | null;
  search?: string;
}

/** A group or a choice: for a date, `id` is the year, month or day. */
export interface VideoLibraryGroup {
  id: number;
  name: string;
  /** How many videos the caller may watch are in it. */
  count: number;
}

export interface VideoLibraryGroups {
  /** `instructor`, `category`, `tag`, `year`, `month` or `day`. */
  kind: string;
  groups: VideoLibraryGroup[];
}

export interface VideoLibrarySuggestions {
  items: VideoLibraryGroup[];
  /** How many choices there are, whatever was typed. */
  total: number;
}

export interface VideoCategory {
  id: number;
  name: string;
  sort_order: number;
  video_count: number;
}

export interface VideoTag {
  id: number;
  name: string;
  video_count: number;
  /** Its videos are kept in a set order. */
  ordered: boolean;
}

/** One of a tag's videos. `hidden` is one the caller may not see: a place in the order and nothing more. */
export interface VideoTagVideo {
  id: number;
  title: string | null;
  status: VideoStatus | null;
  hidden: boolean;
  /** Null when it isn't in the order. */
  position: number | null;
}

export interface VideoTagVideos {
  tag: VideoNamedId;
  /** Those in the order first, in order. */
  items: VideoTagVideo[];
}

/** How far the viewer has got in a video. */
export interface VideoProgress {
  id: number;
  finished: boolean;
  position_ms: number;
}

/** What comes after a video in a tag's order; `video` is null at the end of it. */
export interface VideoNext {
  tag: VideoNamedId;
  video: VideoSummary | null;
}

/** A stack of filters somebody named, to come back to. */
export interface VideoSavedView {
  id: number;
  name: string;
  stack: string;
  search: string;
}
