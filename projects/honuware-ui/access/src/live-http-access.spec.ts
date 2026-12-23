import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable } from 'rxjs';

import { HONUWARE_LIVE_ACCESS, provideHonuwareAccess } from './access-tokens';
import { HonuwareAccessProxy } from './honuware-access-proxy';
import { LiveAccess } from './live-access';
import { LiveHttpAccess } from './live-http-access';
import { LiveJoinRequest, LiveSessionInput, LiveSignalInput } from './live.types';

const SESSION: LiveSessionInput = {
  title: 'Saturday Q&A', description: '', scheduled_start_at: 1_800_000_000_000_000,
  source_url: 'https://youtu.be/dQw4w9WgXcQ', visibility: 'permission', permission_ids: [4],
};
const JOIN: LiveJoinRequest = {
  agrees_to_recording: true, agrees_to_being_shown: true, confirms_adult: true, consent_version: 'v1',
};
const OFFER: LiveSignalInput = { kind: 'offer', body: 'sdp' };
const ICE = [{ urls: ['stun:stun.example.com'] }];

interface Route {
  name: string;
  call: (access: LiveAccess) => Observable<unknown>;
  method: 'GET' | 'POST';
  url: string;
  body?: unknown;
  reply: object;
  /** What the call gives; nothing for one that only does something. */
  gives?: unknown;
}

// Every route as the server's live endpoints have it.
const ROUTES: Route[] = [
  { name: 'listLiveSessions', call: (a) => a.listLiveSessions(), method: 'GET', url: '/api/live_sessions', reply: { items: [{ id: 3 }] }, gives: [{ id: 3 }] },
  { name: 'getLiveSession', call: (a) => a.getLiveSession(3), method: 'GET', url: '/api/live_session/3', reply: { id: 3 }, gives: { id: 3 } },
  { name: 'listManagedLiveSessions', call: (a) => a.listManagedLiveSessions(), method: 'GET', url: '/api/manage_live_sessions', reply: { items: [{ id: 3 }] }, gives: [{ id: 3 }] },
  { name: 'createLiveSession', call: (a) => a.createLiveSession(SESSION), method: 'POST', url: '/api/live_session_create', body: SESSION, reply: { id: 9 }, gives: 9 },
  { name: 'updateLiveSession', call: (a) => a.updateLiveSession(3, SESSION), method: 'POST', url: '/api/live_session_update', body: { ...SESSION, id: 3 }, reply: { id: 3 } },
  { name: 'startLiveSession', call: (a) => a.startLiveSession(3), method: 'POST', url: '/api/live_session_start', body: { id: 3 }, reply: { id: 3 } },
  { name: 'endLiveSession', call: (a) => a.endLiveSession(3), method: 'POST', url: '/api/live_session_end', body: { id: 3 }, reply: { id: 3 } },
  { name: 'cancelLiveSession', call: (a) => a.cancelLiveSession(3), method: 'POST', url: '/api/live_session_cancel', body: { id: 3 }, reply: { id: 3 } },
  { name: 'attachLiveRecording', call: (a) => a.attachLiveRecording(3, 7), method: 'POST', url: '/api/live_session_attach_recording', body: { id: 3, video_id: 7 }, reply: { id: 3 } },
  { name: 'attachLiveRecording with none', call: (a) => a.attachLiveRecording(3, null), method: 'POST', url: '/api/live_session_attach_recording', body: { id: 3, video_id: null }, reply: { id: 3 } },
  { name: 'getLiveParticipation', call: (a) => a.getLiveParticipation(3), method: 'GET', url: '/api/live_participation/3', reply: { participation: null }, gives: { participation: null } },
  { name: 'requestToJoinLive', call: (a) => a.requestToJoinLive(3, JOIN), method: 'POST', url: '/api/live_join_request', body: { ...JOIN, session_id: 3 }, reply: { id: 5 }, gives: { id: 5 } },
  { name: 'cancelJoiningLive', call: (a) => a.cancelJoiningLive(3), method: 'POST', url: '/api/live_join_cancel', body: { session_id: 3 }, reply: { id: 5 }, gives: { id: 5 } },
  { name: 'enterLiveStage', call: (a) => a.enterLiveStage(3), method: 'POST', url: '/api/live_stage_enter', body: { session_id: 3 }, reply: { id: 5 }, gives: { id: 5 } },
  { name: 'leaveLiveStage', call: (a) => a.leaveLiveStage(3), method: 'POST', url: '/api/live_stage_leave', body: { session_id: 3 }, reply: { id: 5 }, gives: { id: 5 } },
  { name: 'listLiveParticipants', call: (a) => a.listLiveParticipants(3), method: 'GET', url: '/api/live_participants/3', reply: { items: [], stage_limit: 2 }, gives: { items: [], stage_limit: 2 } },
  { name: 'inviteLiveParticipant', call: (a) => a.inviteLiveParticipant(5), method: 'POST', url: '/api/live_participant_invite', body: { id: 5 }, reply: { id: 5, status: 'invited' } },
  { name: 'declineLiveParticipant', call: (a) => a.declineLiveParticipant(5), method: 'POST', url: '/api/live_participant_decline', body: { id: 5 }, reply: { id: 5, status: 'declined' } },
  { name: 'sendBackLiveParticipant', call: (a) => a.sendBackLiveParticipant(5), method: 'POST', url: '/api/live_participant_send_back', body: { id: 5 }, reply: { id: 5, status: 'left' } },
  { name: 'removeLiveParticipant', call: (a) => a.removeLiveParticipant(5), method: 'POST', url: '/api/live_participant_remove', body: { id: 5 }, reply: { id: 5, status: 'removed' } },
  { name: 'sendLiveSignalAsGuest', call: (a) => a.sendLiveSignalAsGuest(3, 'view', OFFER), method: 'POST', url: '/api/live_signal', body: { as: 'guest', session_id: 3, to: 'view', kind: 'offer', body: 'sdp' }, reply: { id: 1 } },
  { name: 'sendLiveSignalAsHost', call: (a) => a.sendLiveSignalAsHost(5, OFFER), method: 'POST', url: '/api/live_signal', body: { as: 'host', participant_id: 5, kind: 'offer', body: 'sdp' }, reply: { id: 1 } },
  { name: 'readLiveSignalsAsGuest', call: (a) => a.readLiveSignalsAsGuest(3, 8), method: 'GET', url: '/api/live_signals?as=guest&session_id=3&after=8', reply: { items: [{ id: 9 }] }, gives: [{ id: 9 }] },
  { name: 'readLiveSignalsAsHost', call: (a) => a.readLiveSignalsAsHost(3, 0), method: 'GET', url: '/api/live_signals?as=host&session_id=3&after=0', reply: { items: [] }, gives: [] },
  { name: 'getLiveIceServers', call: (a) => a.getLiveIceServers(), method: 'GET', url: '/api/live_connection_settings', reply: { ice_servers: ICE }, gives: ICE },
  { name: 'createLiveGuestViewKey', call: (a) => a.createLiveGuestViewKey(5), method: 'POST', url: '/api/live_guest_view_key_create', body: { participant_id: 5 }, reply: { key: 'k-1' }, gives: 'k-1' },
];

const VIEW_ROUTES: Route[] = [
  { name: 'sendLiveSignalAsView', call: (a) => a.sendLiveSignalAsView('k-1', OFFER), method: 'POST', url: '/api/live_view_signal', body: OFFER, reply: { id: 1 } },
  { name: 'readLiveSignalsAsView', call: (a) => a.readLiveSignalsAsView('k-1', 4), method: 'GET', url: '/api/live_view_signals?after=4', reply: { items: [{ id: 5 }] }, gives: [{ id: 5 }] },
  { name: 'getLiveIceServersForView', call: (a) => a.getLiveIceServersForView('k-1'), method: 'GET', url: '/api/live_view_connection_settings', reply: { ice_servers: ICE }, gives: ICE },
];

describe('LiveHttpAccess', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  for (const route of ROUTES) {
    it(`${route.name} asks the server's route for it`, () => {
      let given: unknown = 'nothing yet';
      route.call(TestBed.inject(LiveHttpAccess)).subscribe((answer) => (given = answer));
      const { request, flush } = expectRoute(route);
      expect(request.withCredentials).toBeTrue();
      flush();
      expect(given).toEqual(route.gives);
    });
  }

  for (const route of VIEW_ROUTES) {
    it(`${route.name} sends the key in a header, never in the address or as anybody signed in`, () => {
      let given: unknown = 'nothing yet';
      route.call(TestBed.inject(LiveHttpAccess)).subscribe((answer) => (given = answer));
      const { request, flush } = expectRoute(route);
      expect(request.headers.get('X-Guest-View-Key')).toBe('k-1');
      expect(request.urlWithParams).not.toContain('k-1');
      expect(request.withCredentials).toBeFalse();
      flush();
      expect(given).toEqual(route.gives);
    });
  }

  it('goes through the one queue in the proxy, in the order it was asked', () => {
    const proxy = TestBed.inject(HonuwareAccessProxy);
    const all = [...ROUTES, ...VIEW_ROUTES];
    const given: unknown[] = [];
    all.forEach((route, index) => route.call(proxy).subscribe((answer) => (given[index] = answer)));
    for (const route of all) {
      expectRoute(route).flush();
    }
    expect(given).toEqual(all.map((route) => route.gives));
  });

  function expectRoute(route: Route) {
    const sent = http.expectOne(route.url, route.name);
    expect(sent.request.method).toBe(route.method);
    expect(sent.request.body).toEqual(route.body ?? null);
    return { request: sent.request, flush: () => sent.flush(route.reply) };
  }
});

describe('HONUWARE_LIVE_ACCESS', () => {
  it('is the request-serializing proxy by default and in http mode', () => {
    for (const providers of [[], [provideHonuwareAccess()]]) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), ...providers] });
      expect(TestBed.inject(HONUWARE_LIVE_ACCESS)).toBe(TestBed.inject(HonuwareAccessProxy));
    }
  });

  it('is the supplied implementation in mock mode', () => {
    const live = { tag: 'live' } as unknown as LiveAccess;
    TestBed.configureTestingModule({
      providers: [
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        provideHonuwareAccess({ mode: 'mock', crud: {} as any, auth: {} as any, photo: {} as any, live }),
      ],
    });
    expect(TestBed.inject(HONUWARE_LIVE_ACCESS)).toBe(live);
  });
});
