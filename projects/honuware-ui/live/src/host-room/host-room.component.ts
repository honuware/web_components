import {
  ChangeDetectionStrategy,
  Component,
  NgZone,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { HONUWARE_LIVE_ACCESS, LiveParticipant, LiveParticipantList } from '@honuware/ui/access';
import { EMPTY, catchError, throwError } from 'rxjs';

import { LiveMailbox } from '../connection/live-mailbox';
import { HONUWARE_PEER_LINKS, PeerLink } from '../connection/peer-link';
import {
  HONUWARE_LIVE_MEDIA, HostSound, LiveDeviceChoice, LiveDevices, choiceAmong, devicesAfterFailure, isShownDevice, mediaProblem,
  stopTracks,
} from '../media/live-media';
import { HwMediaStreamDirective } from '../media/media-stream.directive';
import { RepeatedRequest } from '../repeated-request';
import { holdRoom } from './room-lock';

const REFRESH_EVERY_MS = 5000;
/** What OBS calls its own on Windows, on a Mac and on Linux. */
const VIRTUAL_CAMERA = /\bobs\b|virtual cam/i;

interface RoomGuest {
  id: number;
  name: string;
  isOnStage: boolean;
  link: PeerLink;
}

/**
 * The page the host keeps open while guests are on. It sends each guest the
 * chosen camera, usually OBS's virtual one, so they see the finished picture,
 * and a sound mix of their own. The host hears the guests from here.
 *
 * Who comes on is hw-host-queue's to decide. This connects whoever the server
 * says is with the host, and hangs up on whoever isn't.
 */
@Component({
  selector: 'hw-host-room',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwMediaStreamDirective, MatButtonModule],
  templateUrl: './host-room.component.html',
  styleUrls: ['./host-room.component.scss'],
  host: { '(window:pagehide)': 'close()' },
})
export class HwHostRoomComponent {
  readonly sessionId = input.required<number>();

  /** `taken` is another window of this browser having the room; `over` is the session having ended. */
  protected readonly state = signal<'waiting' | 'taken' | 'closed' | 'open' | 'over'>('waiting');
  protected readonly opening = signal(false);
  protected readonly problem = signal('');
  protected readonly stream = signal<MediaStream | null>(null);
  protected readonly devices = signal<LiveDevices>({ cameras: [], microphones: [] });
  private readonly guests = signal<readonly RoomGuest[]>([]);
  protected readonly rows = computed(() => this.guests().map((guest) => ({
    id: guest.id, name: guest.name, isBlocked: guest.link.state() === 'failed', text: stateOf(guest),
  })));

  private readonly access = inject(HONUWARE_LIVE_ACCESS);
  private readonly media = inject(HONUWARE_LIVE_MEDIA);
  private readonly peerLinks = inject(HONUWARE_PEER_LINKS);
  private readonly zone = inject(NgZone);

  private refresh: RepeatedRequest<LiveParticipantList> | undefined;
  private mailbox: LiveMailbox | undefined;
  private sound: HostSound | undefined;
  private iceServers: RTCIceServer[] = [];
  private readonly choice = signal<LiveDeviceChoice>({});
  // Which opening of the camera is the latest. The browser takes a while.
  private attempt = 0;
  private readonly heard = new Map<number, MediaStream | null>();

  constructor() {
    effect((onCleanup) => {
      const sessionId = this.sessionId();
      this.state.set('waiting');
      const release = holdRoom(`honuware-live-room-${sessionId}`, {
        onHeld: () => this.state.set('closed'),
        onTaken: () => this.state.set('taken'),
      });
      onCleanup(() => {
        this.hangUp();
        release();
      });
    });

    // What a guest sends goes into the mix as soon as it's there.
    effect(() => {
      for (const { id, link } of this.guests()) {
        const received = link.received();
        if ((this.heard.get(id) ?? null) !== received) {
          this.heard.set(id, received);
          this.sound?.setGuest(id, received);
        }
      }
    });
  }

  protected async open(): Promise<void> {
    if (this.opening() || this.state() !== 'closed') {
      return;
    }
    this.opening.set(true);
    this.problem.set('');
    const attempt = ++this.attempt;
    const isOpen = await this.useDevices(this.choice(), attempt);
    if (attempt !== this.attempt) {
      return;
    }
    if (!isOpen) {
      this.opening.set(false);
      return;
    }
    this.access.getLiveIceServers().subscribe({
      next: (iceServers) => {
        if (attempt === this.attempt) {
          this.opening.set(false);
          this.iceServers = iceServers;
          this.state.set('open');
          this.start();
        }
      },
      error: () => {
        if (attempt === this.attempt) {
          this.hangUp();
          this.problem.set("The room couldn't be opened. Please try again.");
        }
      },
    });
  }

  /** Closes the room, and lets go of everything. The window keeps its place. */
  protected close(): void {
    this.hangUp();
    if (this.state() === 'open') {
      this.state.set('closed');
    }
  }

  protected chooseCamera(list: EventTarget | null): void {
    this.choose({ cameraId: (list as HTMLSelectElement).value });
  }

  protected chooseMicrophone(list: EventTarget | null): void {
    this.choose({ microphoneId: (list as HTMLSelectElement).value });
  }

  protected isShown(kind: 'video' | 'audio', deviceId: string): boolean {
    return isShownDevice(this.stream(), this.choice(), kind, deviceId);
  }

  protected tryAgain(guestId: number): void {
    this.guests().find(({ id }) => id === guestId)?.link.retry();
  }

  /** Turns on what was chosen again, after it stopped or wouldn't open. */
  protected async change(change: LiveDeviceChoice = {}): Promise<void> {
    this.problem.set('');
    await this.useDevices({ ...this.choice(), ...change }, ++this.attempt);
  }

  private choose(change: LiveDeviceChoice): void {
    if (this.state() === 'open') {
      void this.change(change);
    } else {
      // For when the room opens. Nothing is turned on before that.
      this.choice.update((choice) => ({ ...choice, ...change }));
    }
  }

  private async useDevices(choice: LiveDeviceChoice, attempt: number): Promise<boolean> {
    this.choice.set(choice);
    // First, as many cameras can only be open once.
    this.takeStream(null);
    let stream: MediaStream | null = null;
    try {
      stream = await this.openStream(choice, attempt);
      const devices = stream && await this.media.devices();
      if (!stream || !devices || attempt !== this.attempt) {
        stopTracks(stream);
        return false;
      }
      this.devices.set(devices);
      // Devices have names only once one was opened, so this comes second.
      const virtual = choice.cameraId ? undefined : devices.cameras.find(({ label }) => VIRTUAL_CAMERA.test(label));
      if (virtual && stream.getVideoTracks()[0]?.getSettings().deviceId !== virtual.id) {
        stopTracks(stream);
        // OBS may be there without its camera running. Then any other will do.
        stream = await this.openStream({ ...choice, cameraId: virtual.id }, attempt)
          .catch(() => this.openStream(choice, attempt));
        if (!stream) {
          return false;
        }
      }
      this.takeStream(stream);
      return true;
    } catch (error) {
      stopTracks(stream);
      if (attempt === this.attempt) {
        this.problem.set(mediaProblem(error));
        // So that the lists have one that does open.
        const found = await devicesAfterFailure(this.media);
        if (found && attempt === this.attempt) {
          this.devices.set(found);
          this.choice.update((latest) => choiceAmong(latest, found));
        }
      }
      return false;
    }
  }

  /** Null, with nothing left on, when something else has happened meanwhile. */
  private async openStream(choice: LiveDeviceChoice, attempt: number): Promise<MediaStream | null> {
    const stream = await this.media.open(choice);
    if (attempt === this.attempt) {
      return stream;
    }
    stopTracks(stream);
    return null;
  }

  private takeStream(stream: MediaStream | null): void {
    const before = this.stream();
    this.stream.set(stream);
    this.sound?.setMicrophone(stream);
    this.guests().forEach(({ link }) => link.setTrack('video', stream?.getVideoTracks()[0] ?? null));
    stopTracks(before);
    stream?.getTracks().forEach((track) => track.addEventListener('ended', () => {
      if (this.stream() === stream) {
        this.takeStream(null);
        this.problem.set('Your camera or microphone stopped working. Turn them on again.');
      }
    }));
  }

  private start(): void {
    const sessionId = this.sessionId();
    this.sound = this.media.createHostSound();
    this.sound.setMicrophone(this.stream());
    this.mailbox = new LiveMailbox(this.zone, {
      read: (after) => this.access.readLiveSignalsAsHost(sessionId, after),
      // One from a guest who isn't listed yet can go: they are asked to start
      // again as soon as they are.
      receive: (message) => this.guests().find(({ id }) => id === message.participant_id)?.link.receive(message),
      isConnecting: () => this.guests().some(({ link }) => link.state() !== 'connected'),
      onClosed: () => this.finish(),
    });
    this.refresh = new RepeatedRequest(this.zone, {
      request: () => this.access.listLiveParticipants(sessionId),
      next: ({ items }) => this.keepUpWith(items),
      error: (error) => {
        if (error?.status === 404) {
          this.finish();
        }
      },
      delay: () => REFRESH_EVERY_MS,
    });
    this.refresh.now();
    this.mailbox.open();
  }

  private keepUpWith(participants: readonly LiveParticipant[]): void {
    const wanted = participants.filter(({ status }) => status === 'invited' || status === 'on_stage');
    const before = this.guests();
    const [mailbox, sound] = [this.mailbox, this.sound];
    if (!mailbox || !sound) {
      return;
    }
    before.filter(({ id }) => !wanted.some((participant) => participant.id === id)).forEach((guest) => {
      guest.link.close();
      this.heard.delete(guest.id);
      sound.removeGuest(guest.id);
    });
    const arrived: PeerLink[] = [];
    this.guests.set(wanted.map(({ id, name, status }) => {
      let link = before.find((guest) => guest.id === id)?.link;
      if (!link) {
        link = this.peerLinks.create({
          offers: false,
          sends: ['audio', 'video'],
          receives: ['audio'],
          iceServers: this.iceServers,
          send: (message) => mailbox.send(() => this.access.sendLiveSignalAsHost(id, message).pipe(
            // This guest has gone. To the mailbox it would mean the session has.
            catchError((error) => error?.status === 404 ? EMPTY : throwError(() => error)))),
        });
        link.setTrack('audio', sound.trackFor(id));
        link.setTrack('video', this.stream()?.getVideoTracks()[0] ?? null);
        arrived.push(link);
      }
      return { id, name, isOnStage: status === 'on_stage', link };
    }));
    arrived.forEach((link) => link.start());
  }

  private finish(): void {
    this.hangUp();
    this.state.set('over');
  }

  private hangUp(): void {
    untracked(() => {
      this.attempt++;
      this.opening.set(false);
      this.refresh?.stop();
      const guests = this.guests();
      this.guests.set([]);
      guests.forEach(({ link }) => link.close());
      this.mailbox?.close();
      this.takeStream(null);
      this.sound?.close();
      this.sound = this.mailbox = this.refresh = undefined;
      this.heard.clear();
    });
  }
}

function stateOf({ isOnStage, link }: RoomGuest): string {
  switch (link.state()) {
    case 'connected':
      return 'Connected';
    case 'reconnecting':
      return 'The connection dropped. Reconnecting…';
    case 'failed':
      return 'No direct connection could be made. They could try another network, such as their phone\'s.';
    default:
      return isOnStage ? 'Connecting…' : 'Getting ready';
  }
}
