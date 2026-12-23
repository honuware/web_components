import { ChangeDetectionStrategy, Component, DestroyRef, NgZone, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { HONUWARE_LIVE_ACCESS, LiveSessionSummary } from '@honuware/ui/access';

import { RepeatedRequest } from '../repeated-request';
import { formatSessionStart, millisecondsUntil } from '../session-time';

const REFRESH_EVERY_MS = 60_000;

/** The sessions the visitor may watch that are live now or coming up, each opening its own page. */
@Component({
  selector: 'hw-live-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatProgressSpinnerModule, RouterLink],
  templateUrl: './live-list.component.html',
  styleUrls: ['./live-list.component.scss'],
})
export class HwLiveListComponent {
  /** The site's page for one session; a card links to it with the session's ID after it. */
  readonly watchPage = input('/live');

  private readonly sessions = signal<LiveSessionSummary[] | null>(null);
  protected readonly loadFailed = signal(false);
  protected readonly cards = computed(() => this.sessions()?.map((session) => ({
    id: session.id,
    title: session.title,
    description: session.description,
    isLive: session.status === 'live',
    when: millisecondsUntil(session.scheduled_start_at, Date.now()) > 0
      ? formatSessionStart(session.scheduled_start_at) : 'Starting soon.',
  })));

  private readonly access = inject(HONUWARE_LIVE_ACCESS);
  private readonly refresh = new RepeatedRequest(inject(NgZone), {
    request: () => this.access.listLiveSessions(),
    next: (sessions) => {
      this.loadFailed.set(false);
      this.sessions.set(sessions);
    },
    // A list that is up stays up; the next time may work.
    error: () => this.loadFailed.set(this.sessions() === null),
    delay: () => REFRESH_EVERY_MS,
  });

  constructor() {
    this.refresh.now();
    inject(DestroyRef).onDestroy(() => this.refresh.stop());
  }

  protected tryAgain(): void {
    this.loadFailed.set(false);
    this.refresh.now();
  }
}
