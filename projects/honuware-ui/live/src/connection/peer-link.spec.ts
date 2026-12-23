import { fakeAsync, tick } from '@angular/core/testing';
import { LiveSignalInput } from '@honuware/ui/access';
import { fakeAudioTrack, fakeVideoTrack } from '@honuware/ui/testing';

import { BrowserPeerLink, PeerLinkOptions, TrackKind } from './peer-link';

type Kinds = readonly TrackKind[];

function optionsFor(offers: boolean, sends: Kinds, receives: Kinds, send: (signal: LiveSignalInput) => void): PeerLinkOptions {
  return { offers, sends, receives, iceServers: [], send };
}

async function until(what: string, isTrue: () => boolean): Promise<void> {
  const start = Date.now();
  while (!isTrue()) {
    if (Date.now() - start > 8000) {
      throw new Error(`Waited too long until ${what}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe('PeerLink', () => {
  // Real connections, inside this one page: no server is asked for anything.
  describe('between two real RTCPeerConnections', () => {
    let links: BrowserPeerLink[];

    beforeEach(() => (links = []));
    afterEach(() => links.forEach((link) => link.close()));

    /** Two links that hand each other their messages. Nothing arrives while `isHeld`. */
    function pair(offerer: { sends: Kinds; receives: Kinds }) {
      const post = { isHeld: false };
      const deliver = (to: () => BrowserPeerLink) => (signal: LiveSignalInput) =>
        void setTimeout(() => post.isHeld || to().receive(signal));
      const first: BrowserPeerLink = new BrowserPeerLink(optionsFor(true, offerer.sends, offerer.receives, deliver(() => second)));
      const answering = () => new BrowserPeerLink(optionsFor(false, offerer.receives, offerer.sends, deliver(() => first)));
      let second = answering();
      links.push(first, second);
      return {
        first,
        second: () => second,
        post,
        /** The other page is reloaded: a new link, that knows nothing. */
        reloadSecond: () => {
          links.push(second = answering());
          return second;
        },
      };
    }

    const kindsOf = (link: BrowserPeerLink) => (link.received()?.getTracks() ?? []).map((track) => track.kind).sort();

    it('connects, and a picture and a sound arrive', async () => {
      const { first, second } = pair({ sends: ['audio', 'video'], receives: [] });
      const video = fakeVideoTrack();
      first.setTrack('video', video);
      first.setTrack('audio', fakeAudioTrack());
      expect([first.state(), second().state()]).toEqual(['connecting', 'connecting']);
      second().start();
      first.start();
      await until('both are connected', () => first.state() === 'connected' && second().state() === 'connected');
      expect(kindsOf(second())).toEqual(['audio', 'video']);
      expect(second().received()!.getTracks().every((track) => track.readyState === 'live')).toBeTrue();
      expect(first.received()).toBeNull();
      expect(video.readyState).toBe('live');
    });

    it('carries sound both ways and a picture back, as between a guest and the host', async () => {
      const { first, second } = pair({ sends: ['audio'], receives: ['audio', 'video'] });
      first.setTrack('audio', fakeAudioTrack());
      second().setTrack('audio', fakeAudioTrack());
      second().setTrack('video', fakeVideoTrack());
      first.start();
      second().start();
      await until('both are connected', () => first.state() === 'connected' && second().state() === 'connected');
      expect(kindsOf(first)).toEqual(['audio', 'video']);
      expect(kindsOf(second())).toEqual(['audio']);
    });

    it('connects whichever page opens first, and again when one is reloaded', async () => {
      const { first, second, post, reloadSecond } = pair({ sends: ['video'], receives: [] });
      first.setTrack('video', fakeVideoTrack());
      post.isHeld = true;
      first.start();
      await new Promise((resolve) => setTimeout(resolve, 50));
      post.isHeld = false;
      second().start();
      await until('the one that came late is connected', () => second().state() === 'connected');

      const reloaded = reloadSecond();
      reloaded.start();
      await until('the reloaded one is connected', () => reloaded.state() === 'connected' && first.state() === 'connected');
      expect(kindsOf(reloaded)).toEqual(['video']);
    });

    it('tells the other side when it closes, and stops none of the tracks it was lent', async () => {
      const { first, second } = pair({ sends: ['video'], receives: [] });
      const video = fakeVideoTrack();
      first.setTrack('video', video);
      second().start();
      first.start();
      await until('both are connected', () => first.state() === 'connected' && second().state() === 'connected');
      first.close();
      expect(first.state()).toBe('closed');
      await until('the other side has heard', () => second().state() === 'connecting');
      expect(second().received()).toBeNull();
      expect(video.readyState).toBe('live');
    });
  });

  // What the network does, at the times it does it, on a connection of our own.
  describe('when the network changes', () => {
    class StubConnection {
      static made: StubConnection[] = [];
      connectionState = 'new';
      localDescription: { sdp: string } | null = null;
      onicecandidate: ((event: object) => void) | null = null;
      ontrack: ((event: object) => void) | null = null;
      onconnectionstatechange: (() => void) | null = null;
      restarts = 0;
      isClosed = false;
      readonly remote: string[] = [];
      readonly candidates: unknown[] = [];
      private readonly transceivers: unknown[] = [];

      constructor(readonly configuration: RTCConfiguration) {
        StubConnection.made.push(this);
      }
      addTransceiver(kind: string) {
        const transceiver = { receiver: { track: { kind } }, sender: { replaceTrack: () => Promise.resolve() } };
        this.transceivers.push(transceiver);
        return transceiver;
      }
      getTransceivers() {
        return this.transceivers;
      }
      setLocalDescription() {
        this.localDescription = { sdp: `sdp after ${this.restarts} restarts` };
        return Promise.resolve();
      }
      setRemoteDescription({ sdp }: { sdp: string }) {
        this.remote.push(sdp);
        return Promise.resolve();
      }
      addIceCandidate(candidate: unknown) {
        this.candidates.push(candidate);
        return candidate === 'bad' ? Promise.reject(new Error('bad')) : Promise.resolve();
      }
      restartIce() {
        this.restarts++;
      }
      close() {
        this.isClosed = true;
      }
      becomes(state: string) {
        this.connectionState = state;
        this.onconnectionstatechange?.();
      }
    }

    let sent: LiveSignalInput[];
    let link: BrowserPeerLink;
    const real = window.RTCPeerConnection;
    const connection = () => StubConnection.made[StubConnection.made.length - 1];
    const sentKinds = () => sent.map(({ kind }) => kind);
    const bodyOf = (index: number) => JSON.parse(sent[index].body);

    beforeEach(() => {
      StubConnection.made = [];
      (window as { RTCPeerConnection: unknown }).RTCPeerConnection = StubConnection;
      sent = [];
    });
    afterEach(() => {
      link.close();
      window.RTCPeerConnection = real;
    });

    function startOffering(): void {
      link = new BrowserPeerLink(optionsFor(true, ['audio'], ['audio'], (signal) => sent.push(signal)));
      link.start();
      tick();
    }
    function answer(): void {
      link.receive({ kind: 'answer', body: JSON.stringify({ connection: bodyOf(1).connection, sdp: 'theirs' }) });
      tick();
    }

    it('reconnects after a short drop, on the same connection', fakeAsync(() => {
      startOffering();
      answer();
      connection().becomes('connected');
      expect(link.state()).toBe('connected');
      connection().becomes('disconnected');
      expect(link.state()).toBe('reconnecting');
      tick(1999);
      expect(connection().restarts).toBe(0);
      tick(1);
      expect(connection().restarts).toBe(1);
      expect(sentKinds()).toEqual(['bye', 'offer', 'offer']);
      expect(bodyOf(2)).toEqual({ connection: bodyOf(1).connection, sdp: 'sdp after 1 restarts' });
      connection().becomes('connected');
      expect(link.state()).toBe('connected');
      tick(60_000);
      expect(link.state()).toBe('connected');
      expect(StubConnection.made.length).toBe(1);
    }));

    it('leaves a drop that mends itself alone', fakeAsync(() => {
      startOffering();
      answer();
      connection().becomes('connected');
      connection().becomes('disconnected');
      tick(1000);
      connection().becomes('connected');
      tick(60_000);
      expect(connection().restarts).toBe(0);
      expect(link.state()).toBe('connected');
    }));

    it('gives up half a minute after both have answered, and starts afresh when told to', fakeAsync(() => {
      startOffering();
      tick(120_000);
      expect(link.state()).withContext('nobody there yet is no failure').toBe('connecting');
      answer();
      connection().becomes('failed');
      tick(29_999);
      expect(link.state()).toBe('connecting');
      tick(1);
      expect(link.state()).toBe('failed');
      link.retry();
      tick();
      expect(link.state()).toBe('connecting');
      expect(StubConnection.made.length).toBe(2);
      expect(StubConnection.made[0].isClosed).toBeTrue();
    }));

    it('sends the addresses it finds together, and takes those of this attempt only', fakeAsync(() => {
      startOffering();
      connection().onicecandidate!({ candidate: { toJSON: () => 'one' } });
      connection().onicecandidate!({ candidate: { toJSON: () => 'two' } });
      connection().onicecandidate!({ candidate: null });
      expect(sentKinds()).toEqual(['bye', 'offer']);
      tick(200);
      expect(sentKinds()).toEqual(['bye', 'offer', 'candidate']);
      expect(bodyOf(2)).toEqual({ connection: bodyOf(1).connection, candidates: ['one', 'two'] });

      const candidates = (of: string, ...those: string[]) =>
        link.receive({ kind: 'candidate', body: JSON.stringify({ connection: of, candidates: those }) });
      candidates('an older attempt', 'old');
      candidates(bodyOf(1).connection, 'bad', 'good');
      tick();
      expect(connection().candidates).toEqual(['bad', 'good']);
    }));

    it('starts afresh when the other side does while it is still making its offer', fakeAsync(() => {
      // What a browser does with a step on a connection that closed meanwhile: it never ends.
      const really = StubConnection.prototype.setLocalDescription;
      const making = spyOn(StubConnection.prototype, 'setLocalDescription').and.returnValue(new Promise<void>(() => undefined));
      link = new BrowserPeerLink(optionsFor(true, ['audio'], [], (signal) => sent.push(signal)));
      link.start();
      tick();
      expect(sentKinds()).toEqual(['bye']);
      making.and.callFake(function (this: StubConnection) {
        return really.call(this);
      });
      link.receive({ kind: 'bye', body: '' });
      tick();
      expect(StubConnection.made.map(({ isClosed }) => isClosed)).toEqual([true, false]);
      expect(sentKinds()).toEqual(['bye', 'offer']);
    }));

    it('ignores what makes no sense', fakeAsync(() => {
      startOffering();
      for (const body of ['', 'not JSON', 'null', '{}', '{"connection": 3}']) {
        link.receive({ kind: 'answer', body });
      }
      link.receive({ kind: 'offer', body: JSON.stringify({ connection: 'x', sdp: 'theirs' }) });
      tick();
      expect(connection().remote).toEqual([]);
      expect(StubConnection.made.length).toBe(1);
      answer();
      expect(connection().remote).toEqual(['theirs']);
    }));

    it('uses the servers it is given, and does nothing more once closed', fakeAsync(() => {
      const iceServers = [{ urls: ['stun:stun.example.com'] }];
      link = new BrowserPeerLink({ ...optionsFor(true, ['audio'], [], (signal) => sent.push(signal)), iceServers });
      link.start();
      tick();
      expect(connection().configuration).toEqual({ iceServers });
      link.close();
      link.receive({ kind: 'bye', body: '' });
      link.close();
      tick(60_000);
      expect(connection().isClosed).toBeTrue();
      expect(sentKinds()).toEqual(['bye', 'offer', 'bye']);
      expect(link.state()).toBe('closed');
    }));
  });
});
