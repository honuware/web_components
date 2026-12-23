import { Inject, Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { HONUWARE_API_BASE } from './api-base';
import { LiveAccess } from './live-access';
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
import { SIGNED_OUT_IS_AN_ANSWER } from './signed-out';

/** Carries a guest view's key, so it is never in an address, where a log would keep it. */
export const GUEST_VIEW_KEY_HEADER = 'X-Guest-View-Key';

interface Items<T> {
  items: T[];
}

// Default HttpClient implementation of the live sessions' routes.
@Injectable({ providedIn: 'root' })
export class LiveHttpAccess implements LiveAccess {
  constructor(
    private http: HttpClient,
    @Inject(HONUWARE_API_BASE) private base: string,
  ) {}

  listLiveSessions(): Observable<LiveSessionSummary[]> {
    return this.get<Items<LiveSessionSummary>>('live_sessions').pipe(map((answer) => answer.items));
  }

  getLiveSession(sessionId: number): Observable<WatchableLiveSession> {
    return this.get(`live_session/${sessionId}`);
  }

  listManagedLiveSessions(): Observable<ManagedLiveSession[]> {
    return this.get<Items<ManagedLiveSession>>('manage_live_sessions').pipe(map((answer) => answer.items));
  }

  createLiveSession(session: LiveSessionInput): Observable<number> {
    return this.post<{ id: number }>('live_session_create', session).pipe(map((answer) => answer.id));
  }

  updateLiveSession(sessionId: number, session: LiveSessionInput): Observable<void> {
    return this.change('live_session_update', { ...session, id: sessionId });
  }

  startLiveSession(sessionId: number): Observable<void> {
    return this.change('live_session_start', { id: sessionId });
  }

  endLiveSession(sessionId: number): Observable<void> {
    return this.change('live_session_end', { id: sessionId });
  }

  cancelLiveSession(sessionId: number): Observable<void> {
    return this.change('live_session_cancel', { id: sessionId });
  }

  attachLiveRecording(sessionId: number, videoId: number | null): Observable<void> {
    return this.change('live_session_attach_recording', { id: sessionId, video_id: videoId });
  }

  getLiveParticipation(sessionId: number): Observable<LiveParticipationInfo> {
    // The live player asks this for everybody who watches, signed in or not.
    return this.http.get<LiveParticipationInfo>(`${this.base}/live_participation/${sessionId}`, {
      withCredentials: true,
      context: new HttpContext().set(SIGNED_OUT_IS_AN_ANSWER, true),
    });
  }

  requestToJoinLive(sessionId: number, request: LiveJoinRequest): Observable<LiveParticipation> {
    return this.post('live_join_request', { ...request, session_id: sessionId });
  }

  cancelJoiningLive(sessionId: number): Observable<LiveParticipation> {
    return this.post('live_join_cancel', { session_id: sessionId });
  }

  enterLiveStage(sessionId: number): Observable<LiveParticipation> {
    return this.post('live_stage_enter', { session_id: sessionId });
  }

  leaveLiveStage(sessionId: number): Observable<LiveParticipation> {
    return this.post('live_stage_leave', { session_id: sessionId });
  }

  listLiveParticipants(sessionId: number): Observable<LiveParticipantList> {
    return this.get(`live_participants/${sessionId}`);
  }

  inviteLiveParticipant(participantId: number): Observable<void> {
    return this.change('live_participant_invite', { id: participantId });
  }

  declineLiveParticipant(participantId: number): Observable<void> {
    return this.change('live_participant_decline', { id: participantId });
  }

  sendBackLiveParticipant(participantId: number): Observable<void> {
    return this.change('live_participant_send_back', { id: participantId });
  }

  removeLiveParticipant(participantId: number): Observable<void> {
    return this.change('live_participant_remove', { id: participantId });
  }

  sendLiveSignalAsGuest(sessionId: number, to: 'host' | 'view', signal: LiveSignalInput): Observable<void> {
    return this.change('live_signal', { as: 'guest', session_id: sessionId, to, kind: signal.kind, body: signal.body });
  }

  sendLiveSignalAsHost(participantId: number, signal: LiveSignalInput): Observable<void> {
    return this.change('live_signal', {
      as: 'host', participant_id: participantId, kind: signal.kind, body: signal.body,
    });
  }

  readLiveSignalsAsGuest(sessionId: number, after: number): Observable<LiveSignal[]> {
    return this.readSignals('guest', sessionId, after);
  }

  readLiveSignalsAsHost(sessionId: number, after: number): Observable<LiveSignal[]> {
    return this.readSignals('host', sessionId, after);
  }

  getLiveIceServers(): Observable<RTCIceServer[]> {
    return this.get<{ ice_servers: RTCIceServer[] }>('live_connection_settings').pipe(map((answer) => answer.ice_servers));
  }

  createLiveGuestViewKey(participantId: number): Observable<string> {
    return this.post<{ key: string }>('live_guest_view_key_create', { participant_id: participantId })
      .pipe(map((answer) => answer.key));
  }

  // The view's routes go by the key alone, so they are sent as nobody in particular.

  sendLiveSignalAsView(key: string, signal: LiveSignalInput): Observable<void> {
    return this.http
      .post(`${this.base}/live_view_signal`, { kind: signal.kind, body: signal.body }, { headers: keyHeader(key) })
      .pipe(map(() => void 0));
  }

  readLiveSignalsAsView(key: string, after: number): Observable<LiveSignal[]> {
    return this.http
      .get<Items<LiveSignal>>(`${this.base}/live_view_signals`, { params: { after }, headers: keyHeader(key) })
      .pipe(map((answer) => answer.items));
  }

  getLiveIceServersForView(key: string): Observable<RTCIceServer[]> {
    return this.http
      .get<{ ice_servers: RTCIceServer[] }>(`${this.base}/live_view_connection_settings`, { headers: keyHeader(key) })
      .pipe(map((answer) => answer.ice_servers));
  }

  private readSignals(as: 'guest' | 'host', sessionId: number, after: number): Observable<LiveSignal[]> {
    return this.get<Items<LiveSignal>>('live_signals', { as, session_id: sessionId, after })
      .pipe(map((answer) => answer.items));
  }

  private get<T>(route: string, params: Record<string, string | number> = {}): Observable<T> {
    return this.http.get<T>(`${this.base}/${route}`, { params, withCredentials: true });
  }

  private post<T>(route: string, body: unknown): Observable<T> {
    return this.http.post<T>(`${this.base}/${route}`, body, { withCredentials: true });
  }

  private change(route: string, body: unknown): Observable<void> {
    return this.post(route, body).pipe(map(() => void 0));
  }
}

function keyHeader(key: string): Record<string, string> {
  return { [GUEST_VIEW_KEY_HEADER]: key };
}
