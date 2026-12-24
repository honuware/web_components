import { Observable } from 'rxjs';

export type VideoPlayerState = 'unstarted' | 'playing' | 'paused' | 'buffering' | 'ended';

/**
 * What changed: `ready` once, when the video can be controlled; `state` for
 * playing, pausing and muting; `time` for the position or the length; `rate` for
 * the speed or the speeds on offer; `error` when it can't be played.
 */
export type VideoPlayerEvent = 'ready' | 'state' | 'time' | 'rate' | 'error';

/**
 * One way of playing a video. The components control a video only through this,
 * so they work the same whichever player is underneath. Times are in seconds.
 */
export interface VideoPlayerAdapter {
  /** Read the new values from the adapter itself. */
  readonly events: Observable<VideoPlayerEvent>;

  readonly ready: boolean;
  readonly state: VideoPlayerState;
  readonly currentTime: number;
  /** 0 until it's known. */
  readonly duration: number;
  readonly rate: number;
  /** The speeds the player says it can play at. */
  readonly rates: readonly number[];
  readonly muted: boolean;

  play(): void;
  pause(): void;
  seek(seconds: number): void;
  /** Where a video that hasn't played yet is to start, without starting it. */
  openAt(seconds: number): void;
  setRate(rate: number): void;
  setMuted(muted: boolean): void;
  /** Stops listening. The element it was given is left to whoever made it. */
  destroy(): void;
}

/** The speeds to offer when a player can play at any speed. */
export const STANDARD_PLAYBACK_RATES: readonly number[] = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
