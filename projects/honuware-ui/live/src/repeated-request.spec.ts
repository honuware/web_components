import { NgZone } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { RepeatedRequest } from './repeated-request';

describe('RepeatedRequest', () => {
  let asked: Subject<string>[];
  let seen: string[];
  let delay: number | null;
  let repeated: RepeatedRequest<string>;

  beforeEach(() => {
    asked = [];
    seen = [];
    delay = 1000;
    repeated = new RepeatedRequest(TestBed.inject(NgZone), {
      request: () => {
        asked.push(new Subject());
        return asked[asked.length - 1];
      },
      next: (answer) => seen.push(answer),
      error: (error) => seen.push(`failed ${error?.status}`),
      delay: () => delay,
    });
  });

  function answer(text: string): void {
    const request = asked[asked.length - 1];
    request.next(text);
    request.complete();
  }

  it('waits for an answer, then asks again after the delay, whether it worked or not', fakeAsync(() => {
    repeated.now();
    tick(5000);
    expect(asked.length).toBe(1);
    answer('one');
    tick(999);
    expect(asked.length).toBe(1);
    tick(1);
    expect(asked.length).toBe(2);
    asked[1].error({ status: 500 });
    tick(1000);
    expect(asked.length).toBe(3);
    expect(seen).toEqual(['one', 'failed 500']);
    repeated.stop();
  }));

  it('drops the answer to an older question when asked for one now', fakeAsync(() => {
    repeated.now();
    repeated.now();
    asked[0].next('old');
    asked[1].next('new');
    expect(seen).toEqual(['new']);
    repeated.stop();
  }));

  it('asks no more once stopped, or once the delay is null', fakeAsync(() => {
    repeated.now();
    answer('one');
    repeated.stop();
    tick(5000);
    expect(asked.length).toBe(1);

    delay = null;
    repeated.now();
    answer('two');
    tick(5000);
    expect(asked.length).toBe(2);
  }));

  it('never asks again once closed, even when told to', fakeAsync(() => {
    repeated.now();
    repeated.close();
    repeated.now();
    tick(5000);
    expect(asked.length).toBe(1);
    expect(asked[0].observed).toBeFalse();
  }));
});
