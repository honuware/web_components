import { NgZone } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { LiveSignal } from '@honuware/ui/access';
import { Observable, Subject, of, throwError } from 'rxjs';

import { LiveMailbox } from './live-mailbox';

const signal = (id: number): LiveSignal => ({ id, participant_id: 5, from: 'host', kind: 'offer', body: '', created_at: 0 });

describe('LiveMailbox', () => {
  let asked: number[];
  let waiting: LiveSignal[];
  let received: number[];
  let connecting: boolean;
  let failure: number | null;
  let closed: number;
  let mailbox: LiveMailbox;

  beforeEach(() => {
    [asked, waiting, received, connecting, failure, closed] = [[], [], [], true, null, 0];
    mailbox = new LiveMailbox(TestBed.inject(NgZone), {
      read: (after) => {
        asked.push(after);
        return failure ? throwError(() => ({ status: failure })) : of(waiting.filter(({ id }) => id > after));
      },
      receive: ({ id }) => received.push(id),
      isConnecting: () => connecting,
      onClosed: () => closed++,
    });
  });

  it('reads every second while connecting, every five once connected, and each message once', fakeAsync(() => {
    waiting = [signal(3), signal(4)];
    mailbox.open();
    tick(1000);
    waiting.push(signal(9));
    connecting = false;
    tick(1000);
    expect(asked).toEqual([0, 4, 4]);
    expect(received).toEqual([3, 4, 9]);
    tick(4999);
    expect(asked.length).toBe(3);
    tick(1);
    expect(asked).toEqual([0, 4, 4, 9]);
    mailbox.close();
  }));

  it('keeps reading after a failure, and stops at a 404', fakeAsync(() => {
    failure = 500;
    mailbox.open();
    failure = null;
    tick(1000);
    expect(asked.length).toBe(2);
    expect(closed).toBe(0);
    failure = 404;
    tick(1000);
    expect(closed).toBe(1);
    tick(60_000);
    expect(asked.length).toBe(3);
  }));

  it('sends one message at a time, in order, those handed over before it closed too', () => {
    const answers = [new Subject<void>(), new Subject<void>()];
    const sent: number[] = [];
    const message = (index: number) => () => {
      sent.push(index);
      return answers[index];
    };
    mailbox.send(message(0));
    mailbox.send(message(1));
    mailbox.close();
    expect(sent).toEqual([0]);
    answers[0].complete();
    expect(sent).toEqual([0, 1]);
  });

  it('sends a lost message again, but not one the server refused', fakeAsync(() => {
    const statuses = [500, 429, 400];
    let tries = 0;
    const failing = (): Observable<void> => throwError(() => ({ status: statuses[tries++] }));
    mailbox.send(failing);
    let isNextSent = false;
    mailbox.send(() => {
      isNextSent = true;
      return of(void 0);
    });
    tick(2000);
    expect(tries).toBe(2);
    expect(isNextSent).toBeFalse();
    tick(2000);
    expect(tries).toBe(3);
    expect(isNextSent).toBeTrue();
    expect(closed).toBe(0);
    mailbox.send(() => throwError(() => ({ status: 404 })));
    expect(closed).toBe(1);
  }));
});
