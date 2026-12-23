import { ChangeDetectionStrategy, Component, NgZone, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { HONUWARE_LIVE_ACCESS } from '@honuware/ui/access';

import { LiveMailbox } from '../connection/live-mailbox';
import { HONUWARE_PEER_LINKS, PeerLink } from '../connection/peer-link';
import { HwMediaStreamDirective } from '../media/media-stream.directive';
import { RepeatedRequest } from '../repeated-request';

const TRY_AGAIN_MS = 5000;

/**
 * One guest's picture and sound, with nothing around it, for a browser source in
 * OBS. It needs no sign-in, only the key the host made for that guest. Whatever
 * it shows is on air, so when there is no picture it shows nothing at all: no
 * message, and no frozen last frame.
 */
@Component({
  selector: 'hw-guest-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HwMediaStreamDirective],
  templateUrl: './guest-view.component.html',
  styleUrls: ['./guest-view.component.scss'],
  host: { '(window:pagehide)': 'hangUp()' },
})
export class HwGuestViewComponent {
  readonly viewKey = input.required<string>();

  private readonly link = signal<PeerLink | null>(null);
  protected readonly picture = computed(() => {
    const link = this.link();
    const state = link?.state();
    return state === 'connected' || state === 'reconnecting' ? link!.received() : null;
  });

  private readonly access = inject(HONUWARE_LIVE_ACCESS);
  private readonly peerLinks = inject(HONUWARE_PEER_LINKS);
  private readonly zone = inject(NgZone);
  private mailbox: LiveMailbox | undefined;

  constructor() {
    effect((onCleanup) => {
      const key = this.viewKey();
      let isWaiting = true;
      const settings = new RepeatedRequest(this.zone, {
        request: () => this.access.getLiveIceServersForView(key),
        next: (iceServers) => {
          isWaiting = false;
          this.connect(key, iceServers);
        },
        // A key that doesn't work never will. Anything else may pass.
        error: (error) => (isWaiting = error?.status !== 404),
        delay: () => isWaiting ? TRY_AGAIN_MS : null,
      });
      untracked(() => settings.now());
      onCleanup(() => {
        settings.stop();
        this.hangUp();
      });
    });
  }

  protected hangUp(): void {
    const link = untracked(this.link);
    this.link.set(null);
    link?.close();
    this.mailbox?.close();
    this.mailbox = undefined;
  }

  private connect(key: string, iceServers: RTCIceServer[]): void {
    const mailbox = new LiveMailbox(this.zone, {
      read: (after) => this.access.readLiveSignalsAsView(key, after),
      receive: (signal) => this.link()?.receive(signal),
      isConnecting: () => this.link()?.state() !== 'connected',
      onClosed: () => this.hangUp(),
    });
    const link = this.peerLinks.create({
      offers: false,
      sends: [],
      receives: ['audio', 'video'],
      iceServers,
      send: (signal) => mailbox.send(() => this.access.sendLiveSignalAsView(key, signal)),
    });
    this.mailbox = mailbox;
    this.link.set(link);
    link.start();
    mailbox.open();
  }
}
