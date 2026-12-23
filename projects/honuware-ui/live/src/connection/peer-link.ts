import { InjectionToken, Signal, signal } from '@angular/core';
import { LiveSignalInput } from '@honuware/ui/access';

export type TrackKind = 'audio' | 'video';

/**
 * `connecting` until it has worked once, `reconnecting` after a drop, and
 * `failed` when no direct connection could be made. A failed one still comes
 * back by itself if the other side starts again.
 */
export type PeerLinkState = 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'closed';

export interface PeerLinkOptions {
  /** One side makes the offers and the other answers them, so they never talk over each other. */
  offers: boolean;
  sends: readonly TrackKind[];
  receives: readonly TrackKind[];
  iceServers: RTCIceServer[];
  /** Takes a message to the other side. They have to arrive in order. */
  send: (signal: LiveSignalInput) => void;
}

/** One direct connection between two pages, carrying at most one picture and one sound each way. */
export interface PeerLink {
  readonly state: Signal<PeerLinkState>;
  /** What the other side sends, or null before there is any. A new stream each time it changes. */
  readonly received: Signal<MediaStream | null>;
  /** What to send. It may change, or go, while connected. The track stays its owner's to stop. */
  setTrack(kind: TrackKind, track: MediaStreamTrack | null): void;
  /** Tells the other side that this one is here, whoever came first. */
  start(): void;
  /** Takes a message from the other side. */
  receive(signal: LiveSignalInput): void;
  /** Starts again from nothing, after a failure. */
  retry(): void;
  /** Says goodbye, and hangs up. */
  close(): void;
}

export interface PeerLinks {
  create(options: PeerLinkOptions): PeerLink;
}

/** A drop shorter than this mends itself. */
const DROP_MS = 2000;
/** From when both sides have answered, or from a drop. */
const GIVE_UP_MS = 30_000;
/** A browser finds its addresses in a burst, and each message is a request to the server. */
const GATHER_MS = 200;

interface SignalBody {
  /** Names the attempt a message belongs to, so one left over from an earlier attempt is ignored. */
  connection: string;
  sdp?: string;
  candidates?: RTCIceCandidateInit[];
}

/**
 * A PeerLink on the browser's own RTCPeerConnection.
 *
 * Each side says `bye` as it starts. The mailbox then forgets what the two said
 * before, and the side that makes the offers makes a new one. So it doesn't
 * matter which page opens first, or whether one is reloaded half way.
 */
export class BrowserPeerLink implements PeerLink {
  private readonly stateSignal = signal<PeerLinkState>('connecting');
  readonly state = this.stateSignal.asReadonly();
  private readonly receivedSignal = signal<MediaStream | null>(null);
  readonly received = this.receivedSignal.asReadonly();

  private readonly tracks = new Map<TrackKind, MediaStreamTrack | null>();
  private connection: RTCPeerConnection | null = null;
  private connectionId = '';
  private wasConnected = false;
  private gathered: RTCIceCandidateInit[] = [];
  private gathering: ReturnType<typeof setTimeout> | undefined;
  private dropped: ReturnType<typeof setTimeout> | undefined;
  private givingUp: ReturnType<typeof setTimeout> | undefined;
  // What a message asks for takes several steps, and the next one waits for them.
  private work: Promise<void> = Promise.resolve();
  /** Counts the times it started again, so a step from before the last one isn't taken. */
  private era = 0;

  constructor(private readonly options: PeerLinkOptions) {}

  setTrack(kind: TrackKind, track: MediaStreamTrack | null): void {
    this.tracks.set(kind, track);
    for (const transceiver of this.connection?.getTransceivers() ?? []) {
      if (transceiver.receiver.track.kind === kind) {
        this.giveTrack(transceiver, kind);
      }
    }
  }

  start(): void {
    this.options.send({ kind: 'bye', body: '' });
    this.startAgain();
  }

  retry(): void {
    this.start();
  }

  receive(signal: LiveSignalInput): void {
    if (signal.kind === 'bye') {
      this.startAgain();
      return;
    }
    const body = parseBody(signal.body);
    if (!body) {
      return;
    }
    this.next(async () => {
      if (signal.kind === 'offer' && !this.options.offers && body.sdp) {
        await this.answer(body.connection, body.sdp);
      } else if (body.connection !== this.connectionId || !this.connection) {
        // From an attempt that is over.
      } else if (signal.kind === 'answer' && this.options.offers && body.sdp) {
        await this.connection.setRemoteDescription({ type: 'answer', sdp: body.sdp });
        this.giveUpLater();
      } else if (signal.kind === 'candidate') {
        for (const candidate of body.candidates ?? []) {
          // One that doesn't work is one way fewer to connect, and no more than that.
          await this.connection.addIceCandidate(candidate).catch(() => undefined);
        }
      }
    });
  }

  close(): void {
    if (this.state() === 'closed') {
      return;
    }
    this.hangUp();
    this.stateSignal.set('closed');
    this.options.send({ kind: 'bye', body: '' });
  }

  private startAgain(): void {
    if (this.state() === 'closed') {
      return;
    }
    this.hangUp();
    // Whatever was being done was for before. A browser never finishes a step
    // on a connection that closed meanwhile, so waiting for it would be forever.
    this.work = Promise.resolve();
    this.era++;
    this.wasConnected = false;
    this.stateSignal.set('connecting');
    if (this.options.offers) {
      this.next(async () => {
        this.connect(newConnectionId());
        for (const kind of ['audio', 'video'] as const) {
          const direction = this.directionOf(kind);
          if (direction !== 'inactive') {
            this.giveTrack(this.connection!.addTransceiver(kind, { direction }), kind);
          }
        }
        await this.offer();
      });
    }
  }

  private async offer(): Promise<void> {
    const connection = this.connection!;
    await connection.setLocalDescription();
    if (connection === this.connection) {
      this.sendBody('offer', { sdp: connection.localDescription!.sdp });
    }
  }

  private async answer(connectionId: string, sdp: string): Promise<void> {
    if (connectionId !== this.connectionId || !this.connection) {
      this.hangUp();
      this.wasConnected = false;
      this.stateSignal.set('connecting');
      this.connect(connectionId);
    }
    const connection = this.connection!;
    await connection.setRemoteDescription({ type: 'offer', sdp });
    for (const transceiver of connection.getTransceivers()) {
      const kind = transceiver.receiver.track.kind as TrackKind;
      transceiver.direction = this.directionOf(kind);
      this.giveTrack(transceiver, kind);
    }
    await connection.setLocalDescription();
    if (connection === this.connection) {
      this.sendBody('answer', { sdp: connection.localDescription!.sdp });
      this.giveUpLater();
    }
  }

  private connect(connectionId: string): void {
    const connection = new RTCPeerConnection({ iceServers: this.options.iceServers });
    this.connection = connection;
    this.connectionId = connectionId;
    connection.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.gathered.push(candidate.toJSON());
        this.gathering ??= setTimeout(() => this.sendGathered(), GATHER_MS);
      }
    };
    connection.ontrack = ({ track }) =>
      this.receivedSignal.update((stream) => new MediaStream([...(stream?.getTracks() ?? []), track]));
    connection.onconnectionstatechange = () => this.readState(connection);
  }

  private readState(connection: RTCPeerConnection): void {
    if (connection !== this.connection) {
      return;
    }
    switch (connection.connectionState) {
      case 'connected':
        this.wasConnected = true;
        clearTimeout(this.dropped);
        clearTimeout(this.givingUp);
        this.givingUp = undefined;
        this.stateSignal.set('connected');
        break;
      case 'disconnected':
      case 'failed':
        if (this.state() !== 'failed') {
          this.stateSignal.set(this.wasConnected ? 'reconnecting' : 'connecting');
          this.giveUpLater();
          clearTimeout(this.dropped);
          this.dropped = setTimeout(() => this.reconnect(connection), DROP_MS);
        }
        break;
    }
  }

  /** Looks for another way between the two, keeping what each one sends. */
  private reconnect(connection: RTCPeerConnection): void {
    if (!this.options.offers || connection !== this.connection || connection.connectionState === 'connected') {
      return;
    }
    this.next(async () => {
      if (connection === this.connection) {
        connection.restartIce();
        await this.offer();
      }
    });
  }

  private giveUpLater(): void {
    if (this.connection?.connectionState !== 'connected') {
      this.givingUp ??= setTimeout(() => this.stateSignal.set('failed'), GIVE_UP_MS);
    }
  }

  private hangUp(): void {
    [this.gathering, this.dropped, this.givingUp].forEach((timer) => clearTimeout(timer));
    this.gathering = this.dropped = this.givingUp = undefined;
    this.gathered = [];
    this.connection?.close();
    this.connection = null;
    this.connectionId = '';
    this.receivedSignal.set(null);
  }

  private next(step: () => Promise<void>): void {
    const era = this.era;
    this.work = this.work
      .then(() => (this.state() === 'closed' || era !== this.era ? undefined : step()))
      // Hung up half way through a step, or sent something that makes no sense.
      // Either way the next `bye` or offer starts afresh.
      .catch(() => undefined);
  }

  private giveTrack(transceiver: RTCRtpTransceiver, kind: TrackKind): void {
    if (this.options.sends.includes(kind)) {
      void transceiver.sender.replaceTrack(this.tracks.get(kind) ?? null).catch(() => undefined);
    }
  }

  private directionOf(kind: TrackKind): RTCRtpTransceiverDirection {
    const [sends, receives] = [this.options.sends.includes(kind), this.options.receives.includes(kind)];
    return sends ? (receives ? 'sendrecv' : 'sendonly') : (receives ? 'recvonly' : 'inactive');
  }

  private sendGathered(): void {
    this.gathering = undefined;
    this.sendBody('candidate', { candidates: this.gathered });
    this.gathered = [];
  }

  private sendBody(kind: LiveSignalInput['kind'], body: Omit<SignalBody, 'connection'>): void {
    this.options.send({ kind, body: JSON.stringify({ connection: this.connectionId, ...body }) });
  }
}

function newConnectionId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function parseBody(text: string): SignalBody | null {
  try {
    const body = JSON.parse(text);
    return typeof body?.connection === 'string' ? body : null;
  } catch {
    return null;
  }
}

/** Makes the direct connections. A spec provides FakePeerLinks (@honuware/ui/testing), which connects nothing. */
export const HONUWARE_PEER_LINKS = new InjectionToken<PeerLinks>(
  'HONUWARE_PEER_LINKS',
  { providedIn: 'root', factory: () => ({ create: (options: PeerLinkOptions) => new BrowserPeerLink(options) }) },
);
