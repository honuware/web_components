import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  NgZone,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HONUWARE_LIVE_ACCESS, LiveParticipant, LiveParticipantList } from '@honuware/ui/access';
import { ConfirmDialogComponent, ConfirmDialogData } from '@honuware/ui/foundation';
import { Observable } from 'rxjs';

import { RepeatedRequest } from '../repeated-request';
import { formatTimeLeft } from '../session-time';

const REFRESH_EVERY_MS = 5000;
const MINUTE_MS = 60_000;

/**
 * Who is asking to join a live session, and who is on stage, with what the host
 * does about each. The lists are always what the server last said: nothing moves
 * until it has agreed, and after a refusal it is asked again.
 */
@Component({
  selector: 'hw-host-queue',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatProgressSpinnerModule],
  templateUrl: './host-queue.component.html',
  styleUrls: ['./host-queue.component.scss'],
})
export class HwHostQueueComponent {
  readonly sessionId = input.required<number>();

  protected readonly list = signal<LiveParticipantList | null>(null);
  /** When the list came, which is what the waiting times are counted to. */
  private readonly listedAt = signal(0);
  protected readonly asking = computed(() =>
    this.list()?.items.filter(({ status }) => status === 'requested') ?? []);
  protected readonly withHost = computed(() =>
    this.list()?.items.filter(({ status }) => status === 'invited' || status === 'on_stage') ?? []);
  protected readonly isFull = computed(() => this.withHost().length >= (this.list()?.stage_limit ?? 0));

  protected readonly loadProblem = signal('');
  protected readonly busy = signal(false);
  protected readonly status = signal('');
  protected readonly problem = signal('');

  private readonly access = inject(HONUWARE_LIVE_ACCESS);
  private readonly dialog = inject(MatDialog);
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private refresh: RepeatedRequest<LiveParticipantList> | undefined;

  constructor() {
    effect((onCleanup) => {
      const sessionId = this.sessionId();
      const refresh = new RepeatedRequest(this.zone, {
        request: () => this.access.listLiveParticipants(sessionId),
        next: (list) => {
          this.loadProblem.set('');
          this.listedAt.set(Date.now());
          this.showList(list);
        },
        error: () => this.loadProblem.set(this.list()
          ? "This list couldn't be brought up to date. Trying again…" : "The guests couldn't be loaded. Trying again…"),
        delay: () => REFRESH_EVERY_MS,
      });
      this.refresh = refresh;
      this.list.set(null);
      untracked(() => refresh.now());
      onCleanup(() => refresh.close());
    });
  }

  protected waitingText(participant: LiveParticipant): string {
    const waited = this.listedAt() - participant.requested_at / 1000;
    return waited < MINUTE_MS
      ? 'Waiting less than a minute' : `Waiting ${formatTimeLeft(Math.floor(waited / MINUTE_MS) * MINUTE_MS)}`;
  }

  protected bringOn(participant: LiveParticipant): void {
    if (this.isFull()) {
      return;
    }
    this.run(this.access.inviteLiveParticipant(participant.id),
      `${participant.name} is getting ready to come on.`, `${participant.name} couldn't be brought on.`);
  }

  protected decline(participant: LiveParticipant): void {
    this.run(this.access.declineLiveParticipant(participant.id),
      `${participant.name} was declined.`, `${participant.name} couldn't be declined.`);
  }

  protected sendBack(participant: LiveParticipant): void {
    this.run(this.access.sendBackLiveParticipant(participant.id),
      `${participant.name} is back to watching.`, `${participant.name} couldn't be sent back to watching.`);
  }

  protected askToRemove(participant: LiveParticipant): void {
    if (this.busy()) {
      return;
    }
    this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      data: {
        title: `Remove ${participant.name}?`,
        description: "They go off now, and can't come back on in this session. Back to watching lets them ask again.",
        buttonText: 'Remove',
      },
      maxWidth: 'min(560px, calc(100vw - 32px))',
    }).afterClosed().subscribe((confirmed) => {
      if (confirmed) {
        this.run(this.access.removeLiveParticipant(participant.id),
          `${participant.name} was removed.`, `${participant.name} couldn't be removed.`);
      }
    });
  }

  private run(action: Observable<void>, done: string, failed: string): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.status.set('');
    this.problem.set('');
    // An answer on its way is from before this, and would show it undone.
    this.refresh?.stop();
    action.subscribe({
      next: () => {
        this.status.set(done);
        this.finish();
      },
      error: (error) => {
        const why = error?.status === 409 ? error.error?.detail : '';
        this.problem.set(`${failed} ${why || 'Please try again.'}`);
        this.finish();
      },
    });
  }

  private finish(): void {
    this.busy.set(false);
    this.refresh?.now();
  }

  private showList(list: LiveParticipantList): void {
    const hadFocus = this.host.nativeElement.contains(document.activeElement);
    this.list.set(list);
    if (hadFocus) {
      // The button that has it may go with its row, and the keyboard's place with it.
      afterNextRender(() => {
        if (!document.activeElement || document.activeElement === document.body) {
          this.host.nativeElement.querySelector<HTMLElement>('.host-queue__title')?.focus();
        }
      }, { injector: this.injector });
    }
  }
}
