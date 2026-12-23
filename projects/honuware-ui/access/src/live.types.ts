import { PlaybackDescriptor, VideoVisibility } from './video.types';

// Every time in here is microseconds since 1970, as the server keeps them.

/** It only moves forward: `scheduled` to `live` or `cancelled`, and `live` to `ended`. */
export type LiveSessionStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';

/** A session in the list of those coming up and live now. It never says where it is broadcast. */
export interface LiveSessionSummary {
  id: number;
  title: string;
  description: string;
  scheduled_start_at: number;
  status: LiveSessionStatus;
  visibility: VideoVisibility;
  started_at: number | null;
  ended_at: number | null;
}

/** One session with what its page needs to play it. */
export interface WatchableLiveSession extends LiveSessionSummary {
  /** Null until there is a recording the caller may watch. */
  recording_video_id: number | null;
  /** The broadcast while it's live, the recording once there is one, and kind `none` otherwise. */
  playback: PlaybackDescriptor;
}

/** A session as someone who runs them sees it. */
export interface ManagedLiveSession extends LiveSessionSummary {
  /** The broadcast's address, or empty when none has been given yet. */
  source_url: string;
  permission_ids: number[];
  video_id: number | null;
  created_at: number;
  updated_at: number;
}

/** A session to save, whole: an update replaces all of it, and never the status or the recording. */
export interface LiveSessionInput {
  title: string;
  description: string;
  scheduled_start_at: number;
  source_url: string;
  visibility: VideoVisibility;
  permission_ids: number[];
}

/** `requested`, `invited` and `on_stage` are open; the others are over. */
export type LiveParticipantStatus = 'requested' | 'invited' | 'on_stage' | 'declined' | 'left' | 'removed';

/** The caller's own request to join a session. */
export interface LiveParticipation {
  id: number;
  status: LiveParticipantStatus;
  requested_at: number;
  invited_at: number | null;
  on_stage_at: number | null;
  closed_at: number | null;
}

/** What somebody agrees to before they may ask to join. The wording is the site's own. */
export interface LiveConsent {
  text: string;
  /** Changes whenever the wording does. */
  version: string;
  asks_to_confirm_adult: boolean;
}

export interface LiveParticipationInfo {
  /** Null for somebody who never asked. */
  participation: LiveParticipation | null;
  /** Names, and only while the caller is on stage. */
  others_on_stage: string[];
  consent: LiveConsent;
}

export interface LiveJoinRequest {
  agrees_to_recording: boolean;
  agrees_to_being_shown: boolean;
  confirms_adult: boolean;
  /** The version of the wording they were shown. The server refuses an older one. */
  consent_version: string;
}

/** Somebody's request, as the host sees it. */
export interface LiveParticipant extends LiveParticipation {
  person_id: number;
  name: string;
  agreed_to_recording: boolean;
  agreed_to_being_shown: boolean;
  confirmed_adult: boolean;
  consented_at: number | null;
  consent_version: string;
}

export interface LiveParticipantList {
  /** In the order they asked. */
  items: LiveParticipant[];
  /** How many guests may be with the host at once, invited ones included. */
  stage_limit: number;
}

export type LiveSignalParty = 'guest' | 'host' | 'view';
export type LiveSignalKind = 'offer' | 'answer' | 'candidate' | 'bye';

/** A message with which two pages set up a direct connection. */
export interface LiveSignalInput {
  kind: LiveSignalKind;
  /** Up to 32 KB of text. */
  body: string;
}

export interface LiveSignal extends LiveSignalInput {
  id: number;
  participant_id: number;
  from: LiveSignalParty;
  created_at: number;
}
