import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';

import { ASSISTANT_ACTION_TIMEOUT_MS, AssistantActionRunner } from './assistant-action-runner';
import { FakeAdapters } from './assistant-fakes';
import {
  ASSISTANT_ANCHORS, ASSISTANT_CART, ASSISTANT_FORMS, ASSISTANT_NAVIGATION, AssistantActionError,
} from './assistant-tokens';
import { AssistantActionFailure } from './assistant.types';
import { AssistantDockService } from './dock/assistant-dock.service';

const OPEN = { type: 'open_page', route: 'calendar', path: '/calendar', state: {} };
const FILL = { type: 'fill_form', form: 'booking', route: 'calendar', values: { length: '60' } };
const POINT = { type: 'point_to', anchor: 'subscribe' };
const CART = { type: 'add_to_cart', lines: [{}, {}] };
const CHOICES = { type: 'show_choices', choices: ['a', 'b'] };

describe('AssistantActionRunner', () => {
  function setUp({ width = 1440, onlyNavigation = false } = {}) {
    localStorage.clear();
    const adapters = new FakeAdapters();
    TestBed.configureTestingModule({
      providers: [
        { provide: ASSISTANT_NAVIGATION, useValue: adapters },
        ...(onlyNavigation ? [] : [
          { provide: ASSISTANT_CART, useValue: adapters },
          { provide: ASSISTANT_FORMS, useValue: adapters },
          { provide: ASSISTANT_ANCHORS, useValue: adapters },
        ]),
      ],
    });
    const dock = TestBed.inject(AssistantDockService);
    dock.setViewport({ width, height: 800 });
    dock.open();
    return { adapters, dock, runner: TestBed.inject(AssistantActionRunner) };
  }

  it('runs the actions in order, each after the one before has finished', fakeAsync(() => {
    const { adapters, runner } = setUp();
    let opened = () => undefined as void;
    adapters.instead.open = () => new Promise<void>((resolve) => { opened = resolve; });
    let failures: AssistantActionFailure[] | undefined;
    void runner.run([CART, OPEN, FILL, POINT]).then((result) => { failures = result; });
    tick();
    expect(adapters.done).toEqual(['cart 2', 'open /calendar']);
    opened();
    flush();
    expect(adapters.done).toEqual(['cart 2', 'open /calendar', 'fill booking', 'point subscribe']);
    expect(failures).toEqual([]);
  }));

  it('goes on after a failure, and says what failed and why', async () => {
    const { adapters, runner } = setUp();
    adapters.instead.fill = () => Promise.reject(new AssistantActionError('The form is closed.'));
    adapters.instead.point = () => { throw new TypeError('x is undefined'); };
    expect(await runner.run([OPEN, FILL, POINT, CART])).toEqual([
      { action: 'fill_form booking', reason: 'The form is closed.' },
      { action: 'point_to subscribe', reason: "It didn't work." },
    ]);
    expect(adapters.done).toEqual(['open /calendar', 'fill booking', 'point subscribe', 'cart 2']);
  });

  it("doesn't fill in or point at anything when its page didn't open", async () => {
    const { adapters, runner } = setUp();
    adapters.instead.open = () => Promise.reject(new Error());
    const failures = await runner.run([OPEN, FILL, POINT, CART]);
    expect(adapters.done).toEqual(['open /calendar', 'cart 2']);
    expect(failures.map((failure) => failure.action))
      .toEqual(['open_page calendar', 'fill_form booking', 'point_to subscribe']);
    expect(failures[1].reason).toBe("The page it's on didn't open.");
  });

  it('reports what this site or this version cannot do', async () => {
    const { runner } = setUp({ onlyNavigation: true });
    const reason = "This site can't do that.";
    expect(await runner.run([POINT, FILL, CART, { type: 'play_music' }, null])).toEqual([
      { action: 'point_to subscribe', reason }, { action: 'fill_form booking', reason },
      { action: 'add_to_cart', reason }, { action: 'play_music', reason },
      { action: 'an action', reason },
    ]);
  });

  it('never opens an address that is not on this site', async () => {
    const { adapters, runner } = setUp();
    const failures = await runner.run([{ ...OPEN, path: 'https://evil.example' }, POINT]);
    expect(adapters.done).toEqual([]);
    expect(failures.map((failure) => failure.action)).toEqual(['open_page', 'point_to subscribe']);
  });

  it('gives up on an action that never finishes', fakeAsync(() => {
    const { adapters, runner } = setUp();
    adapters.instead.cart = () => new Promise<void>(() => undefined);
    let failures: AssistantActionFailure[] = [];
    void runner.run([CART, OPEN]).then((result) => { failures = result; });
    tick(ASSISTANT_ACTION_TIMEOUT_MS);
    flush();
    expect(failures).toEqual([{ action: 'add_to_cart', reason: 'It took too long.' }]);
    expect(adapters.done).toEqual(['cart 2', 'open /calendar']);
  }));

  it("waits for an earlier reply's actions", fakeAsync(() => {
    const { adapters, runner } = setUp();
    adapters.instead.cart = () => new Promise<void>((resolve) => setTimeout(resolve, 100));
    void runner.run([CART]);
    void runner.run([OPEN]);
    tick(50);
    expect(adapters.done).toEqual(['cart 2']);
    tick(50);
    flush();
    expect(adapters.done).toEqual(['cart 2', 'open /calendar']);
  }));

  it('starts nothing more once stopped, and the next run does not wait', fakeAsync(() => {
    const { adapters, runner } = setUp();
    let opened = () => undefined as void;
    adapters.instead.open = () => new Promise<void>((resolve) => { opened = resolve; });
    let failures: AssistantActionFailure[] | undefined;
    void runner.run([null, OPEN, CART]).then((result) => { failures = result; });
    void runner.run([POINT]);
    tick();
    runner.stop();
    void runner.run([FILL]);
    tick();
    expect(adapters.done).toEqual(['open /calendar', 'fill booking']);
    opened();
    flush();
    expect(adapters.done).toEqual(['open /calendar', 'fill booking']);
    expect(failures).toEqual([]);
  }));

  it('closes the phone sheet before it acts', async () => {
    const { adapters, dock, runner } = setUp({ width: 390 });
    let openThen: boolean | undefined;
    adapters.instead.open = async () => { openThen = dock.isOpen(); };
    await runner.run([OPEN]);
    expect(openThen).toBeFalse();
    expect(dock.isSteppedAside()).toBeTrue();
  });

  it('leaves the sheet alone when there is nothing to do on the page', async () => {
    const { dock, runner } = setUp({ width: 390 });
    expect(await runner.run([CHOICES])).toEqual([]);
    await runner.run([{ type: 'play_music' }]);
    expect(dock.isOpen()).toBeTrue();
  });

  it('leaves a docked or floating panel open', async () => {
    const { dock, runner } = setUp({ width: 1280 });
    await runner.run([OPEN]);
    expect(dock.isOpen()).toBeTrue();
  });
});
