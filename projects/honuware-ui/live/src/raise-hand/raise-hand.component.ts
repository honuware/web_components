import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  NgZone,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { HONUWARE_LIVE_ACCESS, LiveConsent, LiveParticipantStatus, LiveParticipationInfo } from '@honuware/ui/access';

import { RepeatedRequest } from '../repeated-request';

const CHECK_EVERY_MS = 5000;
/** After a first check that failed. Every viewer has one, so not as often. */
const TRY_AGAIN_MS = 15_000;

/**
 * How a viewer asks to come on camera: **Ask to join**, what they agree to in
 * the site's own words, then **Waiting for the host** until the host brings them
 * on, which is `invited`. Nothing here opens a camera.
 */
@Component({
  selector: 'hw-raise-hand',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatCheckboxModule],
  templateUrl: './raise-hand.component.html',
  styleUrls: ['./raise-hand.component.scss'],
})
export class HwRaiseHandComponent {
  readonly sessionId = input.required<number>();
  /** The host has brought them on, or they were on already when this opened. Show hw-guest-stage. */
  readonly invited = output<void>();

  /** Null until the server has answered, and for a session that isn't there. */
  protected readonly status = signal<LiveParticipantStatus | 'none' | 'signed-out' | null>(null);
  protected readonly consent = signal<LiveConsent | null>(null);
  protected readonly isConsenting = signal(false);
  protected readonly agreesToRecording = signal(false);
  protected readonly agreesToBeingShown = signal(false);
  protected readonly confirmsAdult = signal(false);
  protected readonly busy = signal(false);
  protected readonly problem = signal('');

  protected readonly mayAsk = computed(() => ['none', 'left', 'declined'].includes(this.status() ?? ''));

  private readonly access = inject(HONUWARE_LIVE_ACCESS);
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private check: RepeatedRequest<LiveParticipationInfo> | undefined;
  /** The first check failed, and so has every one since. */
  private isUnanswered = false;

  constructor() {
    effect((onCleanup) => {
      const sessionId = this.sessionId();
      const check = new RepeatedRequest(this.zone, {
        request: () => this.access.getLiveParticipation(sessionId),
        next: (info) => this.take(info),
        error: (error) => this.onCheckFailed(error),
        // Once there was an answer, only the host's is waited for.
        delay: () => this.status() === 'requested' ? CHECK_EVERY_MS : this.isUnanswered ? TRY_AGAIN_MS : null,
      });
      this.check = check;
      untracked(() => {
        this.status.set(null);
        this.isUnanswered = false;
        this.closeConsent();
        check.now();
      });
      onCleanup(() => check.close());
    });
  }

  protected openConsent(): void {
    this.problem.set('');
    this.isConsenting.set(true);
    this.focusAfterRender('.raise-hand__consent');
  }

  protected closeConsent(): void {
    this.isConsenting.set(false);
    this.problem.set('');
    [this.agreesToRecording, this.agreesToBeingShown, this.confirmsAdult].forEach((box) => box.set(false));
  }

  protected backFromConsent(): void {
    this.closeConsent();
    this.focusAfterRender('.raise-hand__ask');
  }

  protected ask(): void {
    const consent = this.consent();
    if (this.busy() || !consent) {
      return;
    }
    if (!this.agreesToRecording() || !this.agreesToBeingShown()
      || (consent.asks_to_confirm_adult && !this.confirmsAdult())) {
      this.problem.set('To ask to join, tick every box.');
      return;
    }
    this.problem.set('');
    this.busy.set(true);
    this.access.requestToJoinLive(this.sessionId(), {
      agrees_to_recording: true,
      agrees_to_being_shown: true,
      confirms_adult: this.confirmsAdult(),
      consent_version: consent.version,
    }).subscribe({
      next: () => {
        this.busy.set(false);
        this.closeConsent();
        this.status.set('requested');
        this.check?.now();
        this.focusAfterRender('.raise-hand__cancel');
      },
      error: (error) => this.onRefused(error, "Your request couldn't be sent. Please try again."),
    });
  }

  protected cancel(): void {
    if (this.busy()) {
      return;
    }
    this.problem.set('');
    this.busy.set(true);
    this.access.cancelJoiningLive(this.sessionId()).subscribe({
      next: ({ status }) => {
        this.busy.set(false);
        this.status.set(status);
        this.check?.stop();
        this.focusAfterRender('.raise-hand__ask');
      },
      error: (error) => this.onRefused(error, "Your request couldn't be taken back. Please try again."),
    });
  }

  private take(info: LiveParticipationInfo): void {
    this.onAnswered();
    const status = info.participation?.status ?? 'none';
    const before = this.consent();
    this.consent.set(info.consent);
    if (before && before.version !== info.consent.version) {
      // A box ticked beside other words doesn't count for these.
      [this.agreesToRecording, this.agreesToBeingShown, this.confirmsAdult].forEach((box) => box.set(false));
    }
    this.status.set(status);
    if (status === 'invited' || status === 'on_stage') {
      this.invited.emit();
    }
  }

  private onCheckFailed(error: { status?: number } | null): void {
    if (error?.status === 401) {
      this.onAnswered();
      this.status.set('signed-out');
    } else if (error?.status === 404) {
      this.onAnswered();
      this.status.set(null);
    } else if (this.status() === null) {
      this.isUnanswered = true;
      this.problem.set("Joining isn't available right now.");
    }
  }

  private onAnswered(): void {
    if (this.isUnanswered) {
      this.isUnanswered = false;
      this.problem.set('');
    }
  }

  private onRefused(error: { status?: number; error?: { detail?: string } } | null, otherwise: string): void {
    this.busy.set(false);
    this.problem.set((error?.status === 400 || error?.status === 409) && error.error?.detail || otherwise);
    // It may be the wording that changed, or where the request stands.
    this.check?.now();
  }

  private focusAfterRender(selector: string): void {
    if (this.destroyRef.destroyed) {
      // The answer came after they went to another page.
      return;
    }
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}
