import { Observable, of, throwError } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  LiveAccess,
  LiveConsent,
  LiveJoinRequest,
  LiveParticipant,
  LiveParticipantList,
  LiveParticipantStatus,
  LiveParticipation,
  LiveParticipationInfo,
  LiveSessionInput,
  LiveSessionStatus,
  LiveSessionSummary,
  LiveSignal,
  LiveSignalInput,
  LiveSignalParty,
  ManagedLiveSession,
  PlaybackDescriptor,
  WatchableLiveSession,
} from '@honuware/ui/access';
import { playbackOf } from './mock-video-access';

const OVER: readonly LiveParticipantStatus[] = ['declined', 'left', 'removed'];
const DAY_IN_MICROSECONDS = 24 * 60 * 60 * 1_000_000;
const NOTHING_TO_PLAY: PlaybackDescriptor = { kind: 'none', youtube_id: null, url: null, mime_type: null };

/** The moves a request may make, as the server's `ParticipationService` has them. */
const MOVES: Readonly<Partial<Record<LiveParticipantStatus, readonly LiveParticipantStatus[]>>> = {
  requested: ['invited', 'declined', 'left'],
  invited: ['on_stage', 'declined', 'left', 'removed'],
  on_stage: ['left', 'removed'],
};

export interface MockParticipant extends LiveParticipant {
  session_id: number;
}

export interface MockLiveAccessOptions {
  /** Sessions to start with; whatever isn't given is filled in. */
  sessions?: Partial<ManagedLiveSession>[];
  /** Requests to start with, in session 1 and having agreed to everything unless they say otherwise. */
  participants?: Partial<MockParticipant>[];
  /** The sessions the viewer may watch. By default all but `private` and `link` ones. */
  canWatch?: (session: ManagedLiveSession) => boolean;
  /** Who is signed in, or null for nobody. By default person 1, Ada. */
  person?: { id: number; name: string } | null;
  consent?: Partial<LiveConsent>;
  /** 2 by default, as on the server. */
  stageLimit?: number;
  /** How a recording plays, by its video's ID, or null when there is no such video. */
  recordingOf?: (videoId: number) => PlaybackDescriptor | null;
}

/**
 * In-memory {@link LiveAccess} simulator: live sessions, who asks to join them,
 * and the mailbox, with the server's checks and its refusals (an error whose
 * `status` and `error` are what HttpErrorResponse carries). `person` is whoever
 * is signed in, and a test may change it to act as somebody else. The
 * `manage_videos` permission isn't simulated: every host's route answers.
 */
export class MockLiveAccess implements LiveAccess {
  /** Tests may change these directly. */
  sessions: ManagedLiveSession[] = [];
  participants: MockParticipant[] = [];
  person: { id: number; name: string } | null;
  consent: LiveConsent;
  stageLimit: number;
  iceServers: RTCIceServer[] = [];
  /** The next call to any method fails with this, once. */
  failNextWith: { status: number; error?: unknown } | null = null;
  /** The name of every method called, in order. */
  readonly calls: string[] = [];
  /** Every message still waiting, whoever it's for. */
  signals: (LiveSignal & { to: LiveSignalParty })[] = [];

  private readonly canWatch: (session: ManagedLiveSession) => boolean;
  private readonly recordingOf: (videoId: number) => PlaybackDescriptor | null;
  private readonly viewKeys = new Map<string, number>();
  private nextId = 1;

  constructor(options: MockLiveAccessOptions = {}) {
    this.canWatch = options.canWatch ?? ((session) => session.visibility !== 'private' && session.visibility !== 'link');
    this.recordingOf = options.recordingOf ?? (() => null);
    this.person = options.person === undefined ? { id: 1, name: 'Ada' } : options.person;
    this.consent = {
      text: 'You will be seen and heard live, and in the recording.', version: 'v1', asks_to_confirm_adult: true,
      ...options.consent,
    };
    this.stageLimit = options.stageLimit ?? 2;
    options.sessions?.forEach((session) => this.addSession(session));
    options.participants?.forEach((participant) => this.addParticipant(participant));
  }

  // --- Watching ---

  listLiveSessions(): Observable<LiveSessionSummary[]> {
    return this.answer('listLiveSessions', () => {
      // A session that's more than a day late has been forgotten about.
      const oldest = nowInMicroseconds() - DAY_IN_MICROSECONDS;
      return of(this.sessions
        .filter((session) => session.status === 'live'
          || (session.status === 'scheduled' && session.scheduled_start_at >= oldest))
        .filter((session) => this.canWatch(session))
        .sort((a, b) => Number(b.status === 'live') - Number(a.status === 'live')
          || a.scheduled_start_at - b.scheduled_start_at)
        .map(summaryOf));
    });
  }

  getLiveSession(sessionId: number): Observable<WatchableLiveSession> {
    return this.answer('getLiveSession', () => {
      const session = this.findSession(sessionId);
      if (!session || !this.canWatch(session)) {
        return notFound('There is no such live session.');
      }
      const recording = session.status !== 'live' && session.video_id !== null ? this.recordingOf(session.video_id) : null;
      return of({
        ...summaryOf(session),
        recording_video_id: recording ? session.video_id : null,
        playback: session.status === 'live' ? broadcastOf(session.source_url) : recording ?? NOTHING_TO_PLAY,
      });
    });
  }

  // --- Scheduling and running ---

  listManagedLiveSessions(): Observable<ManagedLiveSession[]> {
    return this.answer('listManagedLiveSessions', () => of(this.sessions
      .map((session) => ({ ...session, permission_ids: [...session.permission_ids] }))
      .sort((a, b) => b.scheduled_start_at - a.scheduled_start_at)));
  }

  createLiveSession(session: LiveSessionInput): Observable<number> {
    return this.answer('createLiveSession', () => problemWith(session) ?? of(this.addSession(session).id));
  }

  updateLiveSession(sessionId: number, session: LiveSessionInput): Observable<void> {
    return this.answer('updateLiveSession', () => {
      const existing = this.findSession(sessionId);
      if (!existing) {
        return notFound('There is no such live session.');
      }
      const problem = problemWith(session);
      if (problem) {
        return problem;
      }
      Object.assign(existing, session, { title: session.title.trim(), updated_at: nowInMicroseconds() });
      return of(void 0);
    });
  }

  startLiveSession(sessionId: number): Observable<void> {
    return this.answer('startLiveSession', () => this.moveSession(
      sessionId, 'scheduled', 'live', 'started_at', 'This session is over. Schedule a new one.'));
  }

  endLiveSession(sessionId: number): Observable<void> {
    return this.answer('endLiveSession', () => this.moveSession(
      sessionId, 'live', 'ended', 'ended_at', 'This session never started. Cancel it instead.'));
  }

  cancelLiveSession(sessionId: number): Observable<void> {
    return this.answer('cancelLiveSession', () => this.moveSession(
      sessionId, 'scheduled', 'cancelled', 'ended_at', 'This session has started already. End it instead.'));
  }

  attachLiveRecording(sessionId: number, videoId: number | null): Observable<void> {
    return this.answer('attachLiveRecording', () => {
      const session = this.findSession(sessionId);
      if (!session) {
        return notFound('There is no such live session.');
      }
      if (session.status !== 'ended') {
        return conflict('End the session before you attach its recording.');
      }
      if (videoId !== null && !this.recordingOf(videoId)) {
        return refused('video_id', 'There is no such video.');
      }
      session.video_id = videoId;
      return of(void 0);
    });
  }

  // --- Joining ---

  getLiveParticipation(sessionId: number): Observable<LiveParticipationInfo> {
    return this.answer('getLiveParticipation', () => {
      if (!this.person) {
        return signedOut();
      }
      const own = this.ownIn(sessionId);
      const session = this.findSession(sessionId);
      if (!own && !(session && this.canWatch(session))) {
        return notFound('There is no such live session.');
      }
      const others = own?.status === 'on_stage'
        ? this.participants.filter((one) => one.session_id === sessionId && one.status === 'on_stage' && one !== own) : [];
      return of({
        participation: own ? ownPartOf(own) : null,
        others_on_stage: others.map(({ name }) => name),
        consent: { ...this.consent },
      });
    });
  }

  requestToJoinLive(sessionId: number, request: LiveJoinRequest): Observable<LiveParticipation> {
    return this.answer('requestToJoinLive', () => {
      const session = this.findSession(sessionId);
      if (!this.person) {
        return signedOut();
      }
      if (!session || !this.canWatch(session)) {
        return notFound('There is no such live session.');
      }
      if (!isOpen(session)) {
        return conflict('This session is over.');
      }
      if (!request.agrees_to_recording) {
        return refused('agrees_to_recording', 'To join, you have to agree to being recorded.');
      }
      if (!request.agrees_to_being_shown) {
        return refused('agrees_to_being_shown', 'To join, you have to agree to being shown.');
      }
      if (this.consent.asks_to_confirm_adult && !request.confirms_adult) {
        return refused('confirms_adult', 'To join, you have to confirm that you are 18 or older.');
      }
      if (request.consent_version !== this.consent.version) {
        return refused('consent_version', 'What you agree to has changed. Read it again before you ask to join.');
      }
      const latest = this.ownIn(sessionId);
      if (latest && !OVER.includes(latest.status)) {
        return conflict('You have asked to join already.');
      }
      if (latest?.status === 'removed') {
        return conflict('The host has closed this session to you.');
      }
      return of(ownPartOf(this.addParticipant({
        session_id: sessionId, person_id: this.person.id, name: this.person.name, status: 'requested',
        confirmed_adult: request.confirms_adult, consent_version: request.consent_version,
      })));
    });
  }

  cancelJoiningLive(sessionId: number): Observable<LiveParticipation> {
    return this.answer('cancelJoiningLive', () => this.leave(sessionId));
  }

  enterLiveStage(sessionId: number): Observable<LiveParticipation> {
    return this.answer('enterLiveStage', () => {
      const own = this.ownIn(sessionId);
      return own ? this.move(own, 'on_stage') : notFound('There is no such request.');
    });
  }

  leaveLiveStage(sessionId: number): Observable<LiveParticipation> {
    return this.answer('leaveLiveStage', () => this.leave(sessionId));
  }

  // --- Hosting ---

  listLiveParticipants(sessionId: number): Observable<LiveParticipantList> {
    return this.answer('listLiveParticipants', () => this.findSession(sessionId)
      ? of({
        items: this.participants.filter((one) => one.session_id === sessionId).map(hostsPartOf),
        stage_limit: this.stageLimit,
      })
      : notFound('There is no such live session.'));
  }

  inviteLiveParticipant(participantId: number): Observable<void> {
    return this.host('inviteLiveParticipant', participantId, 'invited');
  }

  declineLiveParticipant(participantId: number): Observable<void> {
    return this.host('declineLiveParticipant', participantId, 'declined');
  }

  sendBackLiveParticipant(participantId: number): Observable<void> {
    return this.host('sendBackLiveParticipant', participantId, 'left');
  }

  removeLiveParticipant(participantId: number): Observable<void> {
    return this.host('removeLiveParticipant', participantId, 'removed');
  }

  // --- The mailbox ---

  sendLiveSignalAsGuest(sessionId: number, to: 'host' | 'view', signal: LiveSignalInput): Observable<void> {
    return this.answer('sendLiveSignalAsGuest', () => this.send(this.ownIn(sessionId), 'guest', to, signal));
  }

  sendLiveSignalAsHost(participantId: number, signal: LiveSignalInput): Observable<void> {
    return this.answer('sendLiveSignalAsHost', () => this.send(this.findParticipant(participantId), 'host', 'guest', signal));
  }

  readLiveSignalsAsGuest(sessionId: number, after: number): Observable<LiveSignal[]> {
    return this.answer('readLiveSignalsAsGuest', () => this.read(this.ownIn(sessionId), 'guest', after));
  }

  readLiveSignalsAsHost(sessionId: number, after: number): Observable<LiveSignal[]> {
    return this.answer('readLiveSignalsAsHost', () => {
      const session = this.findSession(sessionId);
      if (!session || !isOpen(session)) {
        return notFound('There is no such connection.');
      }
      const guests = this.participants.filter((one) => one.session_id === sessionId).map(({ id }) => id);
      return of(this.waiting((signal) => signal.to === 'host' && guests.includes(signal.participant_id), after));
    });
  }

  getLiveIceServers(): Observable<RTCIceServer[]> {
    return this.answer('getLiveIceServers', () => of(this.iceServers));
  }

  createLiveGuestViewKey(participantId: number): Observable<string> {
    return this.answer('createLiveGuestViewKey', () => {
      if (!this.isWithTheHost(this.findParticipant(participantId))) {
        return notFound('There is no such connection.');
      }
      this.revokeViewKey(participantId);
      const key = `mock_view-key-${this.nextId++}`;
      this.viewKeys.set(key, participantId);
      return of(key);
    });
  }

  sendLiveSignalAsView(key: string, signal: LiveSignalInput): Observable<void> {
    return this.answer('sendLiveSignalAsView', () => this.send(this.guestOfKey(key), 'view', 'guest', signal));
  }

  readLiveSignalsAsView(key: string, after: number): Observable<LiveSignal[]> {
    return this.answer('readLiveSignalsAsView', () => this.read(this.guestOfKey(key), 'view', after));
  }

  getLiveIceServersForView(key: string): Observable<RTCIceServer[]> {
    return this.answer('getLiveIceServersForView', () => this.guestOfKey(key)
      ? of(this.iceServers) : notFound('There is no such connection.'));
  }

  // --- The workings ---

  private addSession(given: Partial<ManagedLiveSession>): ManagedLiveSession {
    const id = given.id ?? Math.max(0, ...this.sessions.map((session) => session.id)) + 1;
    const now = nowInMicroseconds();
    const session: ManagedLiveSession = {
      title: `Session ${id}`, description: '', scheduled_start_at: now, status: 'scheduled', visibility: 'public',
      started_at: null, ended_at: null, source_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', permission_ids: [],
      video_id: null, created_at: now, updated_at: now,
      ...given,
      id,
    };
    this.sessions.push(session);
    return session;
  }

  private addParticipant(given: Partial<MockParticipant>): MockParticipant {
    const id = given.id ?? Math.max(0, ...this.participants.map((one) => one.id)) + 1;
    const now = nowInMicroseconds();
    const participant: MockParticipant = {
      session_id: 1, person_id: id, name: `Guest ${id}`, status: 'requested',
      requested_at: now, invited_at: null, on_stage_at: null, closed_at: null,
      agreed_to_recording: true, agreed_to_being_shown: true, confirmed_adult: true,
      consented_at: now, consent_version: this.consent.version,
      ...given,
      id,
    };
    this.participants.push(participant);
    return participant;
  }

  private findSession(sessionId: number): ManagedLiveSession | undefined {
    return this.sessions.find((session) => session.id === sessionId);
  }

  private findParticipant(participantId: number): MockParticipant | undefined {
    return this.participants.find((one) => one.id === participantId);
  }

  /** The latest request of whoever is signed in. */
  private ownIn(sessionId: number): MockParticipant | undefined {
    return this.participants
      .filter((one) => one.session_id === sessionId && one.person_id === this.person?.id)
      .pop();
  }

  private isWithTheHost(participant: MockParticipant | undefined): participant is MockParticipant {
    const session = participant && this.findSession(participant.session_id);
    return !!session && isOpen(session) && (participant.status === 'invited' || participant.status === 'on_stage');
  }

  private guestOfKey(key: string): MockParticipant | undefined {
    const participantId = this.viewKeys.get(key);
    const participant = participantId === undefined ? undefined : this.findParticipant(participantId);
    return this.isWithTheHost(participant) ? participant : undefined;
  }

  private revokeViewKey(participantId: number): void {
    for (const [key, guest] of this.viewKeys) {
      if (guest === participantId) {
        this.viewKeys.delete(key);
      }
    }
  }

  private moveSession(
    sessionId: number, from: LiveSessionStatus, to: LiveSessionStatus, time: 'started_at' | 'ended_at', refusal: string,
  ): Observable<void> {
    const session = this.findSession(sessionId);
    if (!session) {
      return notFound('There is no such live session.');
    }
    if (session.status !== to) {
      if (session.status !== from) {
        return conflict(refusal);
      }
      if (to !== 'live') {
        this.participants
          .filter((one) => one.session_id === sessionId && !OVER.includes(one.status))
          .forEach((one) => this.close(one, 'left'));
      }
      session.status = to;
      session[time] = nowInMicroseconds();
    }
    return of(void 0);
  }

  private host(name: string, participantId: number, to: LiveParticipantStatus): Observable<void> {
    return this.answer(name, () => {
      const participant = this.findParticipant(participantId);
      if (!participant) {
        return notFound('There is no such request.');
      }
      const full = this.participants
        .filter((one) => one.session_id === participant.session_id && this.isWithTheHost(one)).length >= this.stageLimit;
      if (to === 'invited' && full && participant.status === 'requested') {
        return conflict('The stage is full. Take somebody off first.');
      }
      return this.move(participant, to).pipe(map(() => void 0));
    });
  }

  private leave(sessionId: number): Observable<LiveParticipation> {
    const own = this.ownIn(sessionId);
    if (!own) {
      return notFound('There is no such request.');
    }
    return OVER.includes(own.status) ? of(ownPartOf(own)) : this.move(own, 'left');
  }

  private move(participant: MockParticipant, to: LiveParticipantStatus): Observable<LiveParticipation> {
    const session = this.findSession(participant.session_id);
    if (!session || !isOpen(session)) {
      return conflict('This session is over.');
    }
    if (!MOVES[participant.status]?.includes(to)) {
      return conflict(OVER.includes(participant.status)
        ? 'This request is over already.' : "That can't be done from where this guest is now.");
    }
    if (OVER.includes(to)) {
      this.close(participant, to);
    } else {
      participant.status = to;
      participant[to === 'invited' ? 'invited_at' : 'on_stage_at'] = nowInMicroseconds();
    }
    return of(ownPartOf(participant));
  }

  private close(participant: MockParticipant, to: LiveParticipantStatus): void {
    participant.status = to;
    participant.closed_at = nowInMicroseconds();
    this.signals = this.signals.filter((signal) => signal.participant_id !== participant.id);
    this.revokeViewKey(participant.id);
  }

  private send(
    guest: MockParticipant | undefined, from: LiveSignalParty, to: LiveSignalParty, { kind, body }: LiveSignalInput,
  ): Observable<void> {
    if (!this.isWithTheHost(guest)) {
      return notFound('There is no such connection.');
    }
    if (body.length > 32 * 1024) {
      return refused('body', 'The message is too long: 32 KB at most.');
    }
    if (kind === 'bye') {
      this.signals = this.signals.filter((signal) => signal.participant_id !== guest.id
        || !((signal.from === from && signal.to === to) || (signal.from === to && signal.to === from)));
    }
    this.signals.push({
      id: this.nextId++, participant_id: guest.id, from, to, kind, body, created_at: nowInMicroseconds(),
    });
    return of(void 0);
  }

  private read(guest: MockParticipant | undefined, to: LiveSignalParty, after: number): Observable<LiveSignal[]> {
    return this.isWithTheHost(guest)
      ? of(this.waiting((signal) => signal.to === to && signal.participant_id === guest.id, after))
      : notFound('There is no such connection.');
  }

  private waiting(isMine: (signal: LiveSignal & { to: LiveSignalParty }) => boolean, after: number): LiveSignal[] {
    return this.signals.filter((signal) => signal.id > after && isMine(signal)).slice(0, 100)
      .map(({ id, participant_id, from, kind, body, created_at }) => ({ id, participant_id, from, kind, body, created_at }));
  }

  private answer<T>(name: string, work: () => Observable<T>): Observable<T> {
    this.calls.push(name);
    if (this.failNextWith) {
      const failure = this.failNextWith;
      this.failNextWith = null;
      return throwError(() => failure);
    }
    return work();
  }
}

function nowInMicroseconds(): number {
  return Date.now() * 1000;
}

function isOpen(session: ManagedLiveSession): boolean {
  return session.status === 'scheduled' || session.status === 'live';
}

function summaryOf(session: ManagedLiveSession): LiveSessionSummary {
  const { id, title, description, scheduled_start_at, status, visibility, started_at, ended_at } = session;
  return { id, title, description, scheduled_start_at, status, visibility, started_at, ended_at };
}

function ownPartOf(participant: MockParticipant): LiveParticipation {
  const { id, status, requested_at, invited_at, on_stage_at, closed_at } = participant;
  return { id, status, requested_at, invited_at, on_stage_at, closed_at };
}

function hostsPartOf(participant: MockParticipant): LiveParticipant {
  const { person_id, name, agreed_to_recording, agreed_to_being_shown, confirmed_adult, consented_at, consent_version }
    = participant;
  return {
    ...ownPartOf(participant), person_id, name, agreed_to_recording, agreed_to_being_shown, confirmed_adult,
    consented_at, consent_version,
  };
}

// YouTube's Share button gives /live/<id> for a broadcast. The server reads that as well.
function broadcastOf(sourceUrl: string): PlaybackDescriptor {
  const playback = playbackOf(sourceUrl.replace('/live/', '/shorts/'));
  return playback.kind === 'youtube' ? playback : NOTHING_TO_PLAY;
}

function problemWith(session: LiveSessionInput): Observable<never> | null {
  if (!session.title.trim()) {
    return refused('title', 'Give the session a title.');
  }
  if (!Number.isInteger(session.scheduled_start_at) || session.scheduled_start_at <= 0) {
    return refused('scheduled_start_at', 'Say when the session starts.');
  }
  if (session.source_url.trim() && broadcastOf(session.source_url).kind !== 'youtube') {
    return refused('source_url', "Paste the broadcast's YouTube link.");
  }
  if (session.visibility === 'permission' && session.permission_ids.length === 0) {
    return refused('permission_ids', 'Choose at least one permission that can watch.');
  }
  if (session.visibility !== 'permission' && session.permission_ids.length > 0) {
    return refused('permission_ids', 'Permissions go only with the permission visibility.');
  }
  return null;
}

function refused(field: string, detail: string): Observable<never> {
  return throwError(() => ({ status: 400, error: { type: 'validation_error', status: 400, detail, field } }));
}

function conflict(detail: string): Observable<never> {
  return throwError(() => ({ status: 409, error: { type: 'conflict', status: 409, detail } }));
}

function notFound(detail: string): Observable<never> {
  return throwError(() => ({ status: 404, error: { type: 'not_found', status: 404, detail } }));
}

function signedOut(): Observable<never> {
  return throwError(() => ({ status: 401, error: { type: 'not_authenticated', status: 401, detail: 'Login required' } }));
}
