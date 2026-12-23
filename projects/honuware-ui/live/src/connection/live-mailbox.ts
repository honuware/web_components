import { NgZone } from '@angular/core';
import { LiveSignal } from '@honuware/ui/access';
import { EMPTY, Observable, Subject, catchError, concatMap, defer, retry, throwError, timer } from 'rxjs';

import { RepeatedRequest } from '../repeated-request';

const READ_EVERY_MS = 1000;
const READ_EVERY_MS_CONNECTED = 5000;
const SEND_AGAIN_MS = 2000;
const TRIES = 5;

export interface LiveMailboxOptions {
  read: (after: number) => Observable<LiveSignal[]>;
  receive: (signal: LiveSignal) => void;
  /** Whether anything is still being set up, and so whether to look often. */
  isConnecting: () => boolean;
  /** The server has nothing here for this page any more: the guest is off, or the session is over. */
  onClosed: () => void;
}

/** One page's end of the server's mailbox: reads what comes for it, and sends one message at a time, in order. */
export class LiveMailbox {
  private readonly outgoing = new Subject<() => Observable<void>>();
  private readonly reading: RepeatedRequest<LiveSignal[]>;
  private lastId = 0;
  private isOpen = true;

  constructor(zone: NgZone, private readonly options: LiveMailboxOptions) {
    this.outgoing.pipe(concatMap((send) => defer(send).pipe(
      // A lost message could leave the two waiting for each other for good.
      retry({
        count: TRIES,
        delay: (error) => error?.status === 404 || error?.status === 400 ? throwError(() => error) : timer(SEND_AGAIN_MS),
      }),
      catchError((error) => {
        this.closeIfGone(error);
        return EMPTY;
      }),
    ))).subscribe();
    this.reading = new RepeatedRequest(zone, {
      request: () => options.read(this.lastId),
      next: (signals) => {
        for (const signal of signals) {
          this.lastId = Math.max(this.lastId, signal.id);
          if (this.isOpen) {
            options.receive(signal);
          }
        }
      },
      error: (error) => this.closeIfGone(error),
      delay: () => options.isConnecting() ? READ_EVERY_MS : READ_EVERY_MS_CONNECTED,
    });
  }

  open(): void {
    this.reading.now();
  }

  send(message: () => Observable<void>): void {
    this.outgoing.next(message);
  }

  /** Reads no more. What was already handed over still goes. */
  close(): void {
    this.isOpen = false;
    this.reading.stop();
    this.outgoing.complete();
  }

  private closeIfGone(error: { status?: number } | null): void {
    if (error?.status === 404 && this.isOpen) {
      this.close();
      this.options.onClosed();
    }
  }
}
