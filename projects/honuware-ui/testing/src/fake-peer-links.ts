import { signal } from '@angular/core';
import type { LiveSignalInput } from '@honuware/ui/access';
import type { PeerLink, PeerLinkOptions, PeerLinkState, PeerLinks, TrackKind } from '@honuware/ui/live';

/** A PeerLink that connects nothing. It records what it's told, and a test sets how it stands. */
export class FakePeerLink implements PeerLink {
  /** A test sets these, as the network would. */
  readonly state = signal<PeerLinkState>('connecting');
  readonly received = signal<MediaStream | null>(null);

  /** What it was given to send. */
  readonly tracks = new Map<TrackKind, MediaStreamTrack | null>();
  readonly messages: LiveSignalInput[] = [];
  starts = 0;
  retries = 0;

  constructor(readonly options: PeerLinkOptions) {}

  setTrack(kind: TrackKind, track: MediaStreamTrack | null): void {
    if (!this.options.sends.includes(kind)) {
      throw new Error(`This link doesn't send ${kind}.`);
    }
    this.tracks.set(kind, track);
  }

  start(): void {
    this.starts++;
    this.options.send({ kind: 'bye', body: '' });
  }

  receive(message: LiveSignalInput): void {
    this.messages.push(message);
  }

  retry(): void {
    this.retries++;
    this.state.set('connecting');
  }

  close(): void {
    if (this.state() !== 'closed') {
      this.state.set('closed');
      this.received.set(null);
      this.options.send({ kind: 'bye', body: '' });
    }
  }
}

/**
 * Makes FakePeerLinks, for `HONUWARE_PEER_LINKS`.
 *
 * @example
 * const peers = new FakePeerLinks();
 * providers: [{ provide: HONUWARE_PEER_LINKS, useValue: peers }]
 * // ...once a component has connected:
 * peers.links[0].state.set('connected');
 */
export class FakePeerLinks implements PeerLinks {
  /** Every one made, in order. */
  readonly links: FakePeerLink[] = [];

  create(options: PeerLinkOptions): FakePeerLink {
    const link = new FakePeerLink(options);
    this.links.push(link);
    return link;
  }
}
