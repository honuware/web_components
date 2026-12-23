import { TestBed } from '@angular/core/testing';
import { HONUWARE_LIVE_ACCESS, LiveJoinRequest, LiveSessionInput } from '@honuware/ui/access';
import { Observable } from 'rxjs';

import { MockLiveAccess } from './mock-live-access';
import { HonuwareAccessMocks, provideHonuwareAccessMock } from './provide-honuware-access-mock';

const AGREED: LiveJoinRequest = {
  agrees_to_recording: true, agrees_to_being_shown: true, confirms_adult: true, consent_version: 'v1',
};
const SESSION: LiveSessionInput = {
  title: 'Saturday Q&A', description: '', scheduled_start_at: 1_800_000_000_000_000, source_url: '',
  visibility: 'public', permission_ids: [],
};

// The mock answers at once, so what a call gives is there on the next line.
function valueOf<T>(call: Observable<T>): T {
  let value!: T;
  call.subscribe((answer) => (value = answer));
  return value;
}

function refusalOf(call: Observable<unknown>): { status: number; error: { field?: string; detail: string } } {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let refusal: any;
  call.subscribe({ error: (error) => (refusal = error) });
  return refusal;
}

describe('MockLiveAccess', () => {
  it('lists live sessions first, then the soonest, and only those a viewer may watch', () => {
    const now = Date.now() * 1000;
    const access = new MockLiveAccess({
      sessions: [
        { id: 1, scheduled_start_at: now + 2000 }, { id: 2, scheduled_start_at: now + 1000 }, { id: 3, status: 'live' },
        { id: 4, status: 'ended' }, { id: 5, visibility: 'private' }, { id: 6, scheduled_start_at: 1 },
      ],
    });
    expect(valueOf(access.listLiveSessions()).map(({ id }) => id)).toEqual([3, 2, 1]);
    expect(valueOf(access.listManagedLiveSessions()).length).toBe(6);
    expect(refusalOf(access.getLiveSession(5))).toEqual(refusalOf(access.getLiveSession(99)));
  });

  it('says where to watch only while live, and the recording afterwards', () => {
    let mocks!: HonuwareAccessMocks;
    TestBed.configureTestingModule({
      providers: [provideHonuwareAccessMock({
        live: { sessions: [{ id: 1 }] }, video: { videos: [{ id: 7, source_url: 'https://cdn.example.com/a.mp4' }] },
      }, (made) => (mocks = made))],
    });
    const access = mocks.live;
    expect(TestBed.inject(HONUWARE_LIVE_ACCESS)).toBe(access);
    const playback = () => valueOf(access.getLiveSession(1)).playback.kind;
    expect(playback()).toBe('none');
    access.startLiveSession(1);
    expect(playback()).toBe('youtube');
    expect(refusalOf(access.attachLiveRecording(1, 7)).status).toBe(409);
    access.endLiveSession(1);
    expect(playback()).toBe('none');
    expect(refusalOf(access.attachLiveRecording(1, 99)).error.field).toBe('video_id');
    access.attachLiveRecording(1, 7);
    expect(playback()).toBe('file');
    expect(valueOf(access.getLiveSession(1)).recording_video_id).toBe(7);
  });

  it('moves a session only forward, and does the same move twice without harm', () => {
    const access = new MockLiveAccess({ sessions: [{ id: 1 }, { id: 2 }] });
    expect(refusalOf(access.endLiveSession(1)).status).toBe(409);
    access.startLiveSession(1);
    expect(refusalOf(access.startLiveSession(1))).toBeUndefined();
    expect(refusalOf(access.cancelLiveSession(1)).status).toBe(409);
    access.cancelLiveSession(2);
    expect(refusalOf(access.startLiveSession(2)).status).toBe(409);
    expect(refusalOf(access.startLiveSession(9)).status).toBe(404);
  });

  it('checks a session as the server does', () => {
    const access = new MockLiveAccess();
    const id = valueOf(access.createLiveSession({ ...SESSION, title: ' Saturday ' }));
    access.updateLiveSession(id, { ...SESSION, source_url: 'https://www.youtube.com/live/dQw4w9WgXcQ' });
    expect(access.sessions[0].title).toBe('Saturday Q&A');
    const fieldOf = (change: Partial<LiveSessionInput>) =>
      refusalOf(access.createLiveSession({ ...SESSION, ...change })).error.field;
    expect(fieldOf({ title: ' ' })).toBe('title');
    expect(fieldOf({ scheduled_start_at: 0 })).toBe('scheduled_start_at');
    expect(fieldOf({ source_url: 'https://cdn.example.com/a.mp4' })).toBe('source_url');
    expect(fieldOf({ visibility: 'permission' })).toBe('permission_ids');
    expect(fieldOf({ permission_ids: [1] })).toBe('permission_ids');
    expect(refusalOf(access.updateLiveSession(9, SESSION)).status).toBe(404);
  });

  it('takes a request only with everything agreed to, in the current wording', () => {
    const access = new MockLiveAccess({ sessions: [{ id: 1, status: 'live' }] });
    const fieldOf = (change: Partial<LiveJoinRequest>) =>
      refusalOf(access.requestToJoinLive(1, { ...AGREED, ...change })).error.field;
    expect(fieldOf({ agrees_to_recording: false })).toBe('agrees_to_recording');
    expect(fieldOf({ agrees_to_being_shown: false })).toBe('agrees_to_being_shown');
    expect(fieldOf({ confirms_adult: false })).toBe('confirms_adult');
    expect(fieldOf({ consent_version: 'v0' })).toBe('consent_version');
    expect(access.participants).toEqual([]);
    expect(valueOf(access.requestToJoinLive(1, AGREED)).status).toBe('requested');
    expect(refusalOf(access.requestToJoinLive(1, AGREED)).status).toBe(409);
    access.person = null;
    expect(refusalOf(access.getLiveParticipation(1)).status).toBe(401);
  });

  it('moves a guest on and off, with the limit, and keeps out one who was removed', () => {
    const access = new MockLiveAccess({
      sessions: [{ id: 1, status: 'live' }], stageLimit: 1, participants: [{ id: 5, name: 'Grace' }],
    });
    access.requestToJoinLive(1, AGREED);
    const own = () => valueOf(access.getLiveParticipation(1)).participation!;
    expect(refusalOf(access.enterLiveStage(1)).status).toBe(409);
    access.inviteLiveParticipant(own().id);
    expect(refusalOf(access.inviteLiveParticipant(5)).error.detail).toContain('The stage is full.');
    access.enterLiveStage(1);
    expect(own().status).toBe('on_stage');
    access.sendBackLiveParticipant(own().id);
    expect(own().status).toBe('left');
    expect(refusalOf(access.sendBackLiveParticipant(own().id)).status).toBe(409);

    access.requestToJoinLive(1, AGREED);
    access.inviteLiveParticipant(own().id);
    access.removeLiveParticipant(own().id);
    expect(refusalOf(access.requestToJoinLive(1, AGREED)).error.detail).toContain('closed this session to you');
    access.declineLiveParticipant(5);
    expect(valueOf(access.listLiveParticipants(1)).items.map(({ status }) => status)).toEqual(['declined', 'left', 'removed']);
    expect(valueOf(access.leaveLiveStage(1)).status).toBe('removed');
    expect(refusalOf(access.cancelJoiningLive(2)).status).toBe(404);
  });

  it('tells a guest who else is on stage only while they are on it', () => {
    const access = new MockLiveAccess({
      sessions: [{ id: 1 }],
      participants: [{ person_id: 1, status: 'invited' }, { name: 'Grace', status: 'on_stage' }, { name: 'Alan' }],
    });
    expect(valueOf(access.getLiveParticipation(1)).others_on_stage).toEqual([]);
    access.enterLiveStage(1);
    expect(valueOf(access.getLiveParticipation(1)).others_on_stage).toEqual(['Grace']);
  });

  it('carries messages between a guest and the host and their view, and to nobody else', () => {
    const access = new MockLiveAccess({
      sessions: [{ id: 1 }], participants: [{ id: 5, person_id: 1, status: 'on_stage' }, { id: 6, status: 'on_stage' }],
    });
    const key = valueOf(access.createLiveGuestViewKey(5));
    access.sendLiveSignalAsGuest(1, 'host', { kind: 'offer', body: 'to the host' });
    access.sendLiveSignalAsGuest(1, 'view', { kind: 'offer', body: 'to the view' });
    access.sendLiveSignalAsHost(5, { kind: 'answer', body: 'from the host' });
    access.sendLiveSignalAsHost(6, { kind: 'answer', body: 'to another guest' });
    access.sendLiveSignalAsView(key, { kind: 'answer', body: 'from the view' });

    const bodies = (call: Observable<{ body: string }[]>) => valueOf(call).map(({ body }) => body);
    expect(bodies(access.readLiveSignalsAsHost(1, 0))).toEqual(['to the host']);
    expect(bodies(access.readLiveSignalsAsView(key, 0))).toEqual(['to the view']);
    expect(bodies(access.readLiveSignalsAsGuest(1, 0))).toEqual(['from the host', 'from the view']);
    const [first] = valueOf(access.readLiveSignalsAsGuest(1, 0));
    expect(bodies(access.readLiveSignalsAsGuest(1, first.id))).toEqual(['from the view']);

    // A bye clears what those two said, and no more.
    access.sendLiveSignalAsHost(5, { kind: 'bye', body: '' });
    expect(bodies(access.readLiveSignalsAsHost(1, 0))).toEqual([]);
    expect(bodies(access.readLiveSignalsAsGuest(1, 0))).toEqual(['from the view', '']);
  });

  it('closes the mailbox and the key when the guest is off or the session is over', () => {
    const access = new MockLiveAccess({
      sessions: [{ id: 1, status: 'live' }],
      participants: [{ id: 5, person_id: 1, status: 'on_stage' }, { id: 6, status: 'invited' }],
    });
    const old = valueOf(access.createLiveGuestViewKey(5));
    const key = valueOf(access.createLiveGuestViewKey(5));
    expect(refusalOf(access.getLiveIceServersForView(old)).status).toBe(404);
    expect(valueOf(access.getLiveIceServersForView(key))).toEqual([]);
    access.removeLiveParticipant(5);
    expect(refusalOf(access.readLiveSignalsAsView(key, 0)).status).toBe(404);
    expect(refusalOf(access.readLiveSignalsAsGuest(1, 0)).status).toBe(404);
    expect(refusalOf(access.createLiveGuestViewKey(5)).status).toBe(404);
    access.endLiveSession(1);
    expect(access.participants.map(({ status }) => status)).toEqual(['removed', 'left']);
    expect(refusalOf(access.sendLiveSignalAsHost(6, { kind: 'offer', body: '' })).status).toBe(404);
    expect(refusalOf(access.readLiveSignalsAsHost(1, 0)).status).toBe(404);
  });

  it('fails the next call once when told to', () => {
    const access = new MockLiveAccess();
    access.failNextWith = { status: 500 };
    expect(refusalOf(access.listLiveSessions()).status).toBe(500);
    expect(valueOf(access.listLiveSessions())).toEqual([]);
    expect(access.calls).toEqual(['listLiveSessions', 'listLiveSessions']);
  });
});
