import { NgZone } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

export interface RepeatedRequestOptions<T> {
  request: () => Observable<T>;
  next: (answer: T) => void;
  error?: (error: { status?: number } | null) => void;
  /** How long after an answer or a failure to ask again, or null to stop there. */
  delay: () => number | null;
}

/**
 * Asks the server something again and again, one request at a time: the next
 * one waits for the answer to the last. Its timers stay out of the zone, or each
 * would check the whole page; signals set in `next` update what shows them.
 */
export class RepeatedRequest<T> {
  private request: Subscription | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = true;
  private closed = false;

  constructor(private readonly zone: NgZone, private readonly options: RepeatedRequestOptions<T>) {}

  /** Asks now. An answer still on its way is dropped, so an old one never replaces a newer. */
  now(): void {
    if (this.closed) {
      return;
    }
    this.stop();
    this.stopped = false;
    this.request = this.options.request().subscribe({
      next: (answer) => this.options.next(answer),
      error: (error) => {
        this.options.error?.(error);
        this.askLater();
      },
      complete: () => this.askLater(),
    });
  }

  /** Asks no more, until told to ask now. */
  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.request?.unsubscribe();
  }

  /**
   * Stops for good. For a component that is gone, where the answer to something
   * else may still come, and ask for this now.
   */
  close(): void {
    this.closed = true;
    this.stop();
  }

  private askLater(): void {
    const delay = this.options.delay();
    if (this.stopped || delay === null) {
      return;
    }
    this.zone.runOutsideAngular(() => (this.timer = setTimeout(() => this.now(), delay)));
  }
}
