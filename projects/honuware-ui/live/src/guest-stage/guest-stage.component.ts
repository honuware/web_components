import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  NgZone,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HONUWARE_LIVE_ACCESS, LiveParticipantStatus, LiveParticipationInfo } from '@honuware/ui/access';

import { LiveMailbox } from '../connection/live-mailbox';
import { HONUWARE_PEER_LINKS, PeerLink } from '../connection/peer-link';
import {
  HONUWARE_LIVE_MEDIA, LiveDeviceChoice, LiveDevices, MicrophoneLevel, choiceAmong, devicesAfterFailure, isShownDevice,
  mediaProblem, stopTracks,
} from '../media/live-media';
import { HwMediaStreamDirective } from '../media/media-stream.directive';
import { RepeatedRequest } from '../repeated-request';

const CHECK_EVERY_MS = 5000;
const LEVEL_EVERY_MS = 100;

/** What somebody reads when no direct connection could be made. */
export const NETWORK_BLOCKED = 'Your network is blocking the connection. Try another network, such as your phone\'s.';

/**
 * A guest's place beside the host. First a check of the camera and microphone,
 * which nobody else sees; then the stage, with the host's picture, their own,
 * **Mute**, **Camera off** and **Leave**.
 *
 * It opens the camera only for somebody the host has invited, who has therefore
 * agreed to being shown, and only when they press the button. It lets go of it
 * the moment they leave, are taken off, or close the page.
 *
 * Their picture is sent once, to the guest view. Their sound goes to the guest
 * view and to the host's page, which mixes it for the other guests.
 */
@Component({
  selector: 'hw-guest-stage',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwMediaStreamDirective, MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './guest-stage.component.html',
  styleUrls: ['./guest-stage.component.scss'],
  host: { '(window:pagehide)': 'onPageHidden()' },
})
export class HwGuestStageComponent implements OnInit {
  /** Read once, when it opens. */
  readonly sessionId = input.required<number>();
  /** They left, were taken off, or the session is over. Show the live player again. */
  readonly left = output<void>();

  protected readonly step = signal<'loading' | 'check' | 'stage'>('loading');
  protected readonly stream = signal<MediaStream | null>(null);
  protected readonly devices = signal<LiveDevices>({ cameras: [], microphones: [] });
  /** Not while they are on, unless what they had has stopped or won't open. */
  protected readonly offersDevices = computed(() => {
    const { cameras, microphones } = this.devices();
    return cameras.length + microphones.length > 0 && (this.step() === 'check' || !this.stream());
  });
  protected readonly level = signal(0);
  protected readonly muted = signal(false);
  protected readonly cameraOff = signal(false);
  protected readonly others = signal<string[]>([]);
  protected readonly busy = signal(false);
  protected readonly problem = signal('');

  /** To the host's page and to the guest's own view. */
  private readonly links = signal<{ host: PeerLink; view: PeerLink } | null>(null);
  protected readonly hostStream = computed(() => this.links()?.host.received() ?? null);
  protected readonly blocked = computed(() => {
    const links = this.links();
    return !!links && (links.host.state() === 'failed' || links.view.state() === 'failed');
  });
  protected readonly connectionText = computed(() => {
    const links = this.links();
    if (!links || this.blocked()) {
      return '';
    }
    const [host, view] = [links.host.state(), links.view.state()];
    if (host === 'reconnecting' || view === 'reconnecting') {
      return 'The connection dropped. Reconnecting…';
    }
    if (host !== 'connected') {
      return 'Connecting to the host…';
    }
    return view === 'connected'
      ? "You're on. The host can see and hear you."
      : "The host can hear you, and isn't showing your picture yet.";
  });
  protected readonly blockedText = NETWORK_BLOCKED;

  private readonly access = inject(HONUWARE_LIVE_ACCESS);
  private readonly media = inject(HONUWARE_LIVE_MEDIA);
  private readonly peerLinks = inject(HONUWARE_PEER_LINKS);
  private readonly zone = inject(NgZone);

  private readonly check = new RepeatedRequest<LiveParticipationInfo>(this.zone, {
    request: () => this.access.getLiveParticipation(this.sessionId()),
    next: (info) => this.take(info),
    error: (error) => {
      if (error?.status === 401 || error?.status === 404) {
        this.finish();
      }
    },
    delay: () => CHECK_EVERY_MS,
  });
  private status: LiveParticipantStatus | null = null;
  private isFinished = false;
  // Which opening of the camera is the latest, as the browser takes a while and
  // the person may be gone by then.
  private opening = 0;
  private readonly choice = signal<LiveDeviceChoice>({});
  private levelWatch: MicrophoneLevel | undefined;
  private levelTimer: ReturnType<typeof setInterval> | undefined;
  private mailbox: LiveMailbox | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      const wasOnStage = this.status === 'on_stage' && !this.isFinished;
      this.turnOff();
      this.isFinished = true;
      this.check.close();
      if (wasOnStage) {
        // They went to another page of the site.
        this.leaveQuietly();
      }
    });
  }

  ngOnInit(): void {
    this.check.now();
  }

  /** Turns the camera and microphone on, or changes to others. */
  protected async open(choice: LiveDeviceChoice = this.choice()): Promise<void> {
    // The server lets nobody get this far without having agreed to be shown.
    if (this.status !== 'invited' && this.status !== 'on_stage') {
      return;
    }
    this.choice.set(choice);
    this.problem.set('');
    this.closeCamera();
    const opening = ++this.opening;
    try {
      const stream = await this.media.open(choice);
      if (opening !== this.opening) {
        stopTracks(stream);
        return;
      }
      this.useStream(stream);
      const devices = await this.media.devices();
      if (opening === this.opening) {
        this.devices.set(devices);
      }
    } catch (error) {
      if (opening === this.opening) {
        this.problem.set(mediaProblem(error));
        await this.offerOthers(opening);
      }
    }
  }

  /** Brings the lists up to date, so that they can choose one that does open. */
  private async offerOthers(opening: number): Promise<void> {
    const devices = await devicesAfterFailure(this.media);
    if (devices && opening === this.opening) {
      this.devices.set(devices);
      this.choice.update((choice) => choiceAmong(choice, devices));
    }
  }

  protected chooseCamera(list: EventTarget | null): void {
    void this.open({ ...this.choice(), cameraId: (list as HTMLSelectElement).value });
  }

  protected chooseMicrophone(list: EventTarget | null): void {
    void this.open({ ...this.choice(), microphoneId: (list as HTMLSelectElement).value });
  }

  protected isShown(kind: 'video' | 'audio', deviceId: string): boolean {
    return isShownDevice(this.stream(), this.choice(), kind, deviceId);
  }

  protected goOnStage(): void {
    if (this.busy() || !this.stream()) {
      return;
    }
    this.problem.set('');
    if (this.status === 'on_stage') {
      // They were on, and reloaded the page.
      this.connect();
      return;
    }
    this.busy.set(true);
    this.access.enterLiveStage(this.sessionId()).subscribe({
      next: ({ status }) => {
        if (this.isFinished) {
          // They went while this was on its way, and would hold a place with nobody in it.
          this.leaveQuietly();
          return;
        }
        this.status = status;
        this.connect();
        this.check.now();
      },
      error: (error) => {
        this.busy.set(false);
        this.problem.set(error?.status === 409 && error.error?.detail || "You couldn't be brought on. Please try again.");
        this.check.now();
      },
    });
  }

  protected toggleMuted(): void {
    this.muted.update((muted) => !muted);
    this.applySwitches();
  }

  protected toggleCamera(): void {
    this.cameraOff.update((off) => !off);
    this.applySwitches();
  }

  protected tryAgain(): void {
    const links = this.links();
    [links?.host, links?.view].filter((link) => link?.state() === 'failed').forEach((link) => link!.retry());
  }

  protected leave(): void {
    if (this.busy()) {
      return;
    }
    // First, whatever the server says to it.
    this.turnOff();
    this.step.set('check');
    this.problem.set('');
    this.busy.set(true);
    this.access.leaveLiveStage(this.sessionId()).subscribe({
      next: () => this.finish(),
      error: (error) => {
        this.busy.set(false);
        if (error?.status === 404) {
          this.finish();
        } else {
          this.problem.set("Your camera is off, but the host couldn't be told that you left. Press Leave again.");
        }
      },
    });
  }

  protected onPageHidden(): void {
    this.turnOff();
    if (this.step() === 'stage') {
      // The browser may bring this same page back, with nothing on.
      this.step.set('check');
    }
  }

  private leaveQuietly(): void {
    this.access.leaveLiveStage(this.sessionId()).subscribe({ error: () => undefined });
  }

  private take(info: LiveParticipationInfo): void {
    this.status = info.participation?.status ?? null;
    if (this.status !== 'invited' && this.status !== 'on_stage') {
      this.finish();
      return;
    }
    this.others.set(info.others_on_stage);
    if (this.step() === 'loading') {
      this.step.set('check');
    }
  }

  private useStream(stream: MediaStream): void {
    this.stream.set(stream);
    for (const track of stream.getTracks()) {
      // Pulled out, or taken by the system. Not sent for a stop() of our own.
      track.addEventListener('ended', () => {
        if (this.stream() === stream) {
          this.closeCamera();
          this.problem.set('Your camera or microphone stopped working. Turn them on again.');
        }
      });
    }
    this.applySwitches();
    this.giveTracks();
    this.levelWatch = this.media.watchLevel(stream);
    this.levelTimer = this.zone.runOutsideAngular(
      () => setInterval(() => this.level.set(this.levelWatch?.read() ?? 0), LEVEL_EVERY_MS));
  }

  private applySwitches(): void {
    this.stream()?.getAudioTracks().forEach((track) => (track.enabled = !this.muted()));
    this.stream()?.getVideoTracks().forEach((track) => (track.enabled = !this.cameraOff()));
  }

  private giveTracks(): void {
    const [links, stream] = [this.links(), this.stream()];
    const sound = stream?.getAudioTracks()[0] ?? null;
    links?.host.setTrack('audio', sound);
    links?.view.setTrack('audio', sound);
    links?.view.setTrack('video', stream?.getVideoTracks()[0] ?? null);
  }

  private connect(): void {
    this.busy.set(true);
    this.access.getLiveIceServers().subscribe({
      next: (iceServers) => {
        this.busy.set(false);
        if (this.isFinished || !this.stream()) {
          return;
        }
        this.makeLinks(iceServers);
        this.step.set('stage');
      },
      error: (error) => {
        this.busy.set(false);
        if (error?.status === 404) {
          this.finish();
        } else {
          this.problem.set("The connection couldn't be started. Please try again.");
        }
      },
    });
  }

  private makeLinks(iceServers: RTCIceServer[]): void {
    const sessionId = this.sessionId();
    const mailbox = new LiveMailbox(this.zone, {
      read: (after) => this.access.readLiveSignalsAsGuest(sessionId, after),
      receive: (signal) => {
        const links = this.links();
        (signal.from === 'view' ? links?.view : links?.host)?.receive(signal);
      },
      isConnecting: () => {
        const links = this.links();
        return !links || links.host.state() !== 'connected' || links.view.state() !== 'connected';
      },
      onClosed: () => this.finish(),
    });
    const linkTo = (to: 'host' | 'view') => this.peerLinks.create({
      offers: true,
      sends: to === 'view' ? ['audio', 'video'] : ['audio'],
      receives: to === 'view' ? [] : ['audio', 'video'],
      iceServers,
      send: (signal) => mailbox.send(() => this.access.sendLiveSignalAsGuest(sessionId, to, signal)),
    });
    this.mailbox = mailbox;
    const links = { host: linkTo('host'), view: linkTo('view') };
    this.links.set(links);
    this.giveTracks();
    links.host.start();
    links.view.start();
    mailbox.open();
  }

  private closeCamera(): void {
    this.opening++;
    clearInterval(this.levelTimer);
    this.levelWatch?.stop();
    this.levelWatch = undefined;
    this.level.set(0);
    const stream = this.stream();
    this.stream.set(null);
    this.giveTracks();
    stopTracks(stream);
  }

  /** The camera, the microphone and every connection, at once. */
  private turnOff(): void {
    this.closeCamera();
    const links = this.links();
    this.links.set(null);
    links?.host.close();
    links?.view.close();
    this.mailbox?.close();
    this.mailbox = undefined;
  }

  private finish(): void {
    if (this.isFinished) {
      return;
    }
    this.isFinished = true;
    this.check.close();
    this.turnOff();
    this.left.emit();
  }
}
