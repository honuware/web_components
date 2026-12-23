import { Observable } from 'rxjs';
import {
  LiveJoinRequest,
  LiveParticipantList,
  LiveParticipation,
  LiveParticipationInfo,
  LiveSessionInput,
  LiveSessionSummary,
  LiveSignal,
  LiveSignalInput,
  ManagedLiveSession,
  WatchableLiveSession,
} from './live.types';

// The live sessions' routes (honuware_live, which an app opts into on its
// server). The live components inject HONUWARE_LIVE_ACCESS (see
// access-tokens.ts), never an HTTP client.
//
// Managing and hosting need the `manage_videos` permission or an admin.

export interface LiveAccess {
  // --- Watching: a session the caller may not watch answers 404 like one that doesn't exist. ---

  /** The sessions the caller may watch that are live or coming up: live ones first, then the soonest. */
  listLiveSessions(): Observable<LiveSessionSummary[]>;
  getLiveSession(sessionId: number): Observable<WatchableLiveSession>;

  // --- Scheduling and running sessions. A move the status can't make is a 409. ---

  /** Every session, latest start first. */
  listManagedLiveSessions(): Observable<ManagedLiveSession[]>;
  /** Answers the new session's ID. */
  createLiveSession(session: LiveSessionInput): Observable<number>;
  updateLiveSession(sessionId: number, session: LiveSessionInput): Observable<void>;
  startLiveSession(sessionId: number): Observable<void>;
  endLiveSession(sessionId: number): Observable<void>;
  cancelLiveSession(sessionId: number): Observable<void>;
  /** Once the session has ended. Null takes the recording off. */
  attachLiveRecording(sessionId: number, videoId: number | null): Observable<void>;

  // --- Joining on camera, for somebody signed in. Each is about the caller's own request. ---

  getLiveParticipation(sessionId: number): Observable<LiveParticipationInfo>;
  requestToJoinLive(sessionId: number, request: LiveJoinRequest): Observable<LiveParticipation>;
  /** Takes the request back, or turns the invitation down. */
  cancelJoiningLive(sessionId: number): Observable<LiveParticipation>;
  /** The invited guest comes on stage; 409 for anyone else. */
  enterLiveStage(sessionId: number): Observable<LiveParticipation>;
  leaveLiveStage(sessionId: number): Observable<LiveParticipation>;

  // --- The host's side of it. ---

  listLiveParticipants(sessionId: number): Observable<LiveParticipantList>;
  /** 409 when the stage is full. */
  inviteLiveParticipant(participantId: number): Observable<void>;
  declineLiveParticipant(participantId: number): Observable<void>;
  /** Back to watching; they may ask again. */
  sendBackLiveParticipant(participantId: number): Observable<void>;
  /** Off, and not back on in this session. */
  removeLiveParticipant(participantId: number): Observable<void>;

  // --- The mailbox through which two pages connect directly. 404 once a guest is off or the session is over. ---

  sendLiveSignalAsGuest(sessionId: number, to: 'host' | 'view', signal: LiveSignalInput): Observable<void>;
  sendLiveSignalAsHost(participantId: number, signal: LiveSignalInput): Observable<void>;
  /** What came for the caller after the message `after` (0 for all), oldest first, at most 100. */
  readLiveSignalsAsGuest(sessionId: number, after: number): Observable<LiveSignal[]>;
  readLiveSignalsAsHost(sessionId: number, after: number): Observable<LiveSignal[]>;
  /** The servers that help two pages find each other, as `RTCPeerConnection` takes them. */
  getLiveIceServers(): Observable<RTCIceServer[]>;

  // --- A guest's view: a page with no sign-in, only the key the host made for it. ---

  /** The only answer that ever holds the key. A new one stops the guest's old one. */
  createLiveGuestViewKey(participantId: number): Observable<string>;
  sendLiveSignalAsView(key: string, signal: LiveSignalInput): Observable<void>;
  readLiveSignalsAsView(key: string, after: number): Observable<LiveSignal[]>;
  getLiveIceServersForView(key: string): Observable<RTCIceServer[]>;
}
