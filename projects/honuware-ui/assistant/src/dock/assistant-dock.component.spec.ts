import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NEVER, Subject, of } from 'rxjs';

import { FakeAdapters, FakeAssistantApi, fakeReply, fakeStatus, httpError } from '../assistant-fakes';
import { ASSISTANT_API, ASSISTANT_NAVIGATION } from '../assistant-tokens';
import { AssistantService } from '../assistant.service';
import { AssistantStatus } from '../assistant.types';
import { AssistantDockComponent } from './assistant-dock.component';
import { ASSISTANT_DOCK_STORAGE_KEY, AssistantDockService } from './assistant-dock.service';

// The shell the README describes: the page, then the dock, in a flex container.
@Component({
  selector: 'hw-dock-host',
  imports: [AssistantDockComponent],
  template: `<div class="shell">
    <div class="page"><button type="button" class="on-the-page">Page</button></div>
    <hw-assistant-dock></hw-assistant-dock>
  </div>`,
  styles: `
    .shell { display: flex; position: relative; height: 700px; }
    .shell:has(.assistant-dock--docked:is(.assistant-dock--top, .assistant-dock--bottom)) { flex-direction: column; }
    .page { flex: 1; min-width: 0; min-height: 0; }
  `,
})
class HostComponent {}

@Component({ selector: 'hw-over-the-sheet', template: '<button type="button">Stay</button>' })
class DialogComponent {}

describe('AssistantDockComponent', () => {
  let api: FakeAssistantApi;

  beforeEach(() => {
    localStorage.clear();
    api = new FakeAssistantApi();
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideNoopAnimations(),
        { provide: ASSISTANT_API, useValue: api },
        { provide: ASSISTANT_NAVIGATION, useValue: new FakeAdapters() },
      ],
    });
  });

  afterEach(() => localStorage.clear());

  function render(width: number, { open = true, height = 900 } = {}) {
    const dock = TestBed.inject(AssistantDockService);
    dock.setViewport({ width, height });
    const fixture = TestBed.createComponent(HostComponent);
    const element = fixture.nativeElement as HTMLElement;
    const shell = element.querySelector<HTMLElement>('.shell')!;
    shell.style.width = `${width}px`;
    fixture.autoDetectChanges();
    if (open) dock.open();
    fixture.detectChanges();
    const find = (selector: string) => element.querySelector<HTMLElement>(selector);
    const labelled = (label: string) => find(`[aria-label="${label}"]`);
    const host = find('hw-assistant-dock')!;
    const box = (one: HTMLElement) => {
      const [rect, from] = [one.getBoundingClientRect(), shell.getBoundingClientRect()];
      return { left: rect.left - from.left, top: rect.top - from.top, width: rect.width, height: rect.height };
    };
    const key = (target: EventTarget, name: string, more: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
      target.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    return { fixture, dock, element, find, labelled, host, box, key, page: () => box(find('.page')!),
      launcher: () => find('.assistant-dock__launcher'), input: () => find('#hw-assistant-input') };
  }

  it('docks at 1,440: 400 px on the right, beside a page of 1,040', () => {
    const { host, box, page } = render(1440);
    expect(box(host)).toEqual({ left: 1040, top: 0, width: 400, height: 700 });
    expect(page()).toEqual({ left: 0, top: 0, width: 1040, height: 700 });
  });

  it('floats at 1,280 over a page that keeps its width', () => {
    const { host, box, page, find } = render(1280);
    expect(getComputedStyle(host).position).toBe('absolute');
    expect(getComputedStyle(host).boxShadow).not.toBe('none');
    expect(box(host)).toEqual({ left: 880, top: 0, width: 400, height: 700 });
    expect(page().width).toBe(1280);
    expect(find('section')?.getAttribute('role')).toBe('region');
  });

  it('is a full-screen sheet at 390', () => {
    const { host, find, labelled } = render(390);
    expect(getComputedStyle(host).position).toBe('fixed');
    const { left, top, width, height } = host.getBoundingClientRect();
    expect([left, top]).toEqual([0, 0]);
    expect(width).toBe(document.documentElement.clientWidth);
    expect(height).toBe(window.innerHeight);
    expect(find('section')?.getAttribute('role')).toBe('dialog');
    expect(find('section')?.getAttribute('aria-modal')).toBe('true');
    // Nowhere to move it, and nothing to resize.
    expect(labelled('Move the panel')).toBeNull();
    expect(find('[role=separator]')).toBeNull();
  });

  it('sits on each side, though it comes after the page', () => {
    const { fixture, dock, host, box, page } = render(1440);
    const on = (side: 'left' | 'top' | 'bottom') => {
      dock.moveTo(side);
      fixture.detectChanges();
      return [box(host), page()];
    };
    expect(on('left')).toEqual([
      { left: 0, top: 0, width: 400, height: 700 }, { left: 400, top: 0, width: 1040, height: 700 }]);
    expect(on('top')).toEqual([
      { left: 0, top: 0, width: 1440, height: 320 }, { left: 0, top: 320, width: 1440, height: 380 }]);
    expect(on('bottom')).toEqual([
      { left: 0, top: 380, width: 1440, height: 320 }, { left: 0, top: 0, width: 1440, height: 380 }]);
  });

  it('moves from its menu', async () => {
    const { fixture, labelled, dock } = render(1440);
    labelled('Move the panel')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const items = Array.from(document.querySelectorAll<HTMLElement>('[role=menuitemradio]'));
    expect(items.map((item) => item.querySelector('span span, .mat-mdc-menu-item-text')?.textContent?.trim()))
      .toEqual(['Right', 'Left', 'Top', 'Bottom']);
    expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false']);
    items[1].click();
    expect(dock.layout().side).toBe('left');
  });

  it('is restored on its side after a reload, without taking the focus', () => {
    localStorage.setItem(ASSISTANT_DOCK_STORAGE_KEY, '{"side":"left","sideSize":350,"open":true}');
    spyOnProperty(window, 'innerWidth').and.returnValue(1440);
    const { host, box, input } = render(1440, { open: false });
    expect(box(host)).toEqual({ left: 0, top: 0, width: 350, height: 700 });
    expect(input()).not.toBeNull();
    expect(host.contains(document.activeElement)).toBeFalse();
  });

  describe('its splitter', () => {
    it('resizes by keyboard, within the limits', () => {
      const { key, labelled, host, box } = render(2000);
      const splitter = labelled('Resize')!;
      key(splitter, 'ArrowLeft');
      expect(box(host).width).toBe(416);
      key(splitter, 'ArrowRight');
      expect(box(host).width).toBe(400);
      key(splitter, 'End');
      expect(box(host).width).toBe(1000);
      key(splitter, 'Home');
      expect(box(host).width).toBe(320);
      expect(splitter.getAttribute('aria-valuenow')).toBe('320');
      expect(splitter.getAttribute('aria-valuemin')).toBe('320');
      expect(splitter.getAttribute('aria-valuemax')).toBe('1000');
      expect(splitter.getAttribute('aria-orientation')).toBe('vertical');
      expect(key(splitter, 'a').defaultPrevented).toBeFalse();
    });

    it('resizes by dragging on every side, and saves the size at the end', () => {
      const { fixture, dock, labelled, host, box, find } = render(2000);
      // A made-up pointer can't be captured.
      spyOn(HTMLElement.prototype, 'setPointerCapture');
      const drag = (x: number, y: number) => {
        const send = (type: string, clientX: number, clientY: number) => labelled('Resize')!.dispatchEvent(
          new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY }));
        send('pointermove', 0, 0);
        send('pointerdown', 0, 0);
        const shell = find('.shell')!.getBoundingClientRect();
        send('pointermove', shell.left + x, shell.top + y);
        const during = localStorage.getItem(ASSISTANT_DOCK_STORAGE_KEY);
        send('pointerup', 0, 0);
        send('pointermove', 0, 0);
        fixture.detectChanges();
        expect(localStorage.getItem(ASSISTANT_DOCK_STORAGE_KEY)).not.toBe(during);
        return box(host);
      };
      expect(drag(1450, 0).width).toBe(550);
      dock.moveTo('left');
      fixture.detectChanges();
      expect(drag(600, 0).width).toBe(600);
      dock.moveTo('top');
      fixture.detectChanges();
      expect(drag(0, 250).height).toBe(250);
      dock.moveTo('bottom');
      fixture.detectChanges();
      expect(drag(0, 400).height).toBe(300);
    });

    it('is let go when the panel closes in the middle of a drag', () => {
      const { fixture, dock, labelled, host, box, find, key } = render(2000);
      spyOn(HTMLElement.prototype, 'setPointerCapture');
      const send = (type: string, x: number) => {
        labelled('Resize')!.dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, button: 0, clientX: find('.shell')!.getBoundingClientRect().left + x }));
        fixture.detectChanges();
      };
      send('pointerdown', 1600);
      send('pointermove', 1500);
      expect(box(host).width).toBe(500);
      key(labelled('Resize')!, 'Escape');
      expect(dock.isOpen()).toBeFalse();
      dock.open();
      fixture.detectChanges();
      send('pointermove', 1300);
      expect(box(host).width).toBe(500);
      // And it can be dragged again.
      send('pointerdown', 1500);
      send('pointermove', 1400);
      expect(box(host).width).toBe(600);
    });
  });

  describe("its splitter's catch area", () => {
    /** The rules for a touch screen, applied whatever the tests run on. */
    function asOnATouchScreen(): () => void {
      const lists = Array.from(document.styleSheets)
        .flatMap((sheet) => Array.from(sheet.cssRules))
        .filter((rule) => rule instanceof CSSMediaRule)
        .map((rule) => rule.media)
        .filter((media) => media.mediaText === '(pointer: coarse)');
      expect(lists.length).toBeGreaterThan(0);
      lists.forEach((media) => media.mediaText = 'all');
      return () => lists.forEach((media) => media.mediaText = '(pointer: coarse)');
    }

    /** What a tap reaches there, `dx` and `dy` from the element's middle. The window is smaller than the shell. */
    function tapped(element: HTMLElement, dx: number, dy: number): Element | null {
      const middle = () => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return [left + width / 2 + dx, top + height / 2 + dy];
      };
      const [x, y] = middle();
      window.scrollBy(x - window.innerWidth / 2, y - window.innerHeight / 2);
      const [scrolledX, scrolledY] = middle();
      return document.elementFromPoint(scrolledX, scrolledY);
    }

    for (const { screen, touch, reach } of [
      { screen: 'with a mouse', touch: false, reach: 3 },
      { screen: 'on a touch screen', touch: true, reach: 19 },
    ]) {
      for (const side of ['right', 'left', 'top', 'bottom'] as const) {
        it(`reaches over the page, and not over the panel's controls: ${side}, ${screen}`, () => {
          const { fixture, dock, element, labelled } = render(1440);
          dock.moveTo(side);
          fixture.detectChanges();
          const splitter = labelled('Resize')!;
          const restore = touch ? asOnATouchScreen() : () => undefined;
          try {
            const controls = Array.from(element.querySelectorAll<HTMLElement>('section button, section textarea'));
            // Move, New conversation, Close, the message and Send.
            expect(controls.length).toBe(5);
            for (const control of controls) {
              const { width, height } = control.getBoundingClientRect();
              const [x, y] = [width / 2 - 1, height / 2 - 1];
              const points = { middle: [0, 0], left: [-x, 0], right: [x, 0], top: [0, -y], bottom: [0, y] };
              for (const [where, [dx, dy]] of Object.entries(points)) {
                const context = `${control.getAttribute('aria-label') ?? control.className}, its ${where}`;
                const hit = tapped(control, dx, dy);
                expect(hit).withContext(context).not.toBe(splitter);
                // The control, or at its very edge the neighbour's own room for a finger.
                expect(hit?.closest('button, textarea')).withContext(context).toBeTruthy();
                if (where === 'middle') expect(control.contains(hit)).withContext(context).toBeTrue();
              }
            }
            const out = 2 + reach;
            const [dx, dy] = { right: [-out, 0], left: [out, 0], top: [0, out], bottom: [0, -out] }[side];
            expect(tapped(splitter, dx, dy)).toBe(splitter);
          } finally {
            restore();
          }
        });
      }
    }
  });

  describe('its Dock button', () => {
    const dockButton = (element: HTMLElement) =>
      Array.from(element.querySelectorAll('button')).find((one) => one.textContent?.trim() === 'Dock');

    it('is there only while it floats', () => {
      expect(dockButton(render(1440).element)).toBeUndefined();
    });

    it('explains why it floats', () => {
      const { fixture, element, find } = render(1280);
      dockButton(element)!.click();
      fixture.detectChanges();
      expect(find('.assistant-dock__explanation')?.textContent).toContain('too narrow for both');
      expect(dockButton(element)!.getAttribute('aria-expanded')).toBe('true');
      dockButton(element)!.click();
      fixture.detectChanges();
      expect(find('.assistant-dock__explanation')).toBeNull();
    });

    it('docks it narrower where that is enough', () => {
      const { fixture, element, host, box, page } = render(1400);
      dockButton(element)!.click();
      fixture.detectChanges();
      expect(box(host).width).toBe(376);
      expect(page().width).toBe(1024);
    });

    it('leaves the focus in the panel when it goes, so Esc still closes it', () => {
      const { fixture, element, dock, host, key } = render(1400);
      dockButton(element)!.focus();
      dockButton(element)!.click();
      fixture.detectChanges();
      expect(dockButton(element)).toBeUndefined();
      expect(host.contains(document.activeElement)).toBeTrue();
      key(document.activeElement!, 'Escape');
      expect(dock.isOpen()).toBeFalse();
    });
  });

  describe('turned into a sheet while open', () => {
    const narrow = ({ fixture, dock }: ReturnType<typeof render>) => {
      dock.setViewport({ width: 960, height: 600 });
      fixture.detectChanges();
    };

    it('takes the focus from the page it covers', () => {
      const rendered = render(1440);
      rendered.find('.on-the-page')!.focus();
      narrow(rendered);
      expect(document.activeElement).toBe(rendered.find('[role=dialog]'));
    });

    it('keeps the focus where it is in the panel, or takes it when that control goes', () => {
      const rendered = render(1440);
      const { fixture, dock, input, labelled, find } = rendered;
      expect(document.activeElement).toBe(input());
      narrow(rendered);
      expect(document.activeElement).toBe(input());
      dock.setViewport({ width: 1440, height: 900 });
      fixture.detectChanges();
      labelled('Resize')!.focus();
      narrow(rendered);
      expect(document.activeElement).toBe(find('[role=dialog]'));
    });

    it('leaves the focus in a dialog that lies over it', () => {
      const rendered = render(1440);
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      dialog.tabIndex = -1;
      document.body.append(dialog);
      try {
        dialog.focus();
        narrow(rendered);
        expect(document.activeElement).toBe(dialog);
      } finally {
        dialog.remove();
      }
    });
  });

  describe('closed', () => {
    it('is a button with its name, and the page keeps its width', () => {
      const { fixture, launcher, page, input } = render(1440, { open: false });
      TestBed.inject(AssistantService).start();
      fixture.detectChanges();
      expect(launcher()?.textContent?.trim()).toBe('Helper');
      expect(launcher()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      expect(page().width).toBe(1440);
      launcher()!.click();
      fixture.detectChanges();
      expect(input()).not.toBeNull();
      expect(document.activeElement).toBe(input());
    });

    it('gives the focus back to that button, from Close or Esc', () => {
      const { fixture, dock, launcher, labelled, input, key } = render(1440);
      expect(document.activeElement).toBe(input());
      labelled('Close')!.focus();
      labelled('Close')!.click();
      fixture.detectChanges();
      expect(dock.isOpen()).toBeFalse();
      expect(document.activeElement).toBe(launcher());
      launcher()!.click();
      fixture.detectChanges();
      key(input()!, 'Escape');
      expect(dock.isOpen()).toBeFalse();
      expect(document.activeElement).toBe(launcher());
    });

    it('reads Back to chat after the sheet got out of the way, and opens it again', () => {
      const { fixture, dock, launcher } = render(390);
      dock.stepAside();
      fixture.detectChanges();
      expect(launcher()?.textContent?.trim()).toBe('Back to chat');
      launcher()!.click();
      fixture.detectChanges();
      expect(dock.isOpen()).toBeTrue();
    });

    it('takes the focus after the sheet got out of the way, unless something on the page has it', () => {
      const { fixture, dock, find, launcher } = render(390);
      dock.stepAside();
      fixture.detectChanges();
      expect(document.activeElement).toBe(launcher());
      launcher()!.click();
      fixture.detectChanges();
      dock.stepAside();
      find('.on-the-page')!.focus();
      fixture.detectChanges();
      expect(launcher()).not.toBeNull();
      expect(document.activeElement).toBe(find('.on-the-page'));
    });
  });

  it('keeps Tab inside the sheet, and not inside a docked panel', () => {
    const { fixture, dock, element, labelled } = render(390);
    // What Tab reaches past either end of the sheet, which sends it round to the other.
    const ends = () => Array.from(element.querySelectorAll<HTMLElement>('.cdk-focus-trap-anchor[tabindex="0"]'));
    expect(ends().length).toBe(2);
    labelled('Close')!.focus();
    ends()[1].focus();
    expect(document.activeElement).toBe(labelled('New conversation'));
    ends()[0].focus();
    expect(document.activeElement?.textContent?.trim()).toBe('Send');
    dock.setViewport({ width: 1440, height: 900 });
    fixture.detectChanges();
    expect(ends()).toEqual([]);
  });

  describe('opened with nothing to type in', () => {
    const cases: [string, FakeAssistantApi['status']][] = [
      ["couldn't be loaded", httpError(500)],
      ["isn't available to you", of({ available: false })],
      ['Loading…', NEVER],
    ];
    for (const [words, status] of cases) {
      it(`takes the focus, and closes with Esc: ${words}`, () => {
        api.status = status;
        const { fixture, dock, host, launcher, key } = render(1440, { open: false });
        launcher()!.click();
        fixture.detectChanges();
        expect(host.textContent).toContain(words);
        expect(host.contains(document.activeElement)).toBeTrue();
        key(document.activeElement!, 'Escape');
        expect(dock.isOpen()).toBeFalse();
        expect(document.activeElement).toBe(launcher());
      });
    }

    it('moves the focus on to the input once it has loaded, also after Try again', () => {
      let held = new Subject<AssistantStatus>();
      api.status = held;
      const { fixture, element, host, input } = render(1440);
      held.error({ status: 500 });
      fixture.detectChanges();
      expect(host.textContent).toContain("couldn't be loaded");
      expect(host.contains(document.activeElement)).toBeTrue();
      api.status = held = new Subject<AssistantStatus>();
      const again = Array.from(element.querySelectorAll('button')).find((one) => one.textContent?.trim() === 'Try again')!;
      again.focus();
      again.click();
      fixture.detectChanges();
      expect(host.textContent).toContain('Loading…');
      expect(host.contains(document.activeElement)).toBeTrue();
      held.next(fakeStatus());
      fixture.detectChanges();
      expect(document.activeElement).toBe(input());
    });

    it('leaves the focus on the page when they went there before it had loaded', () => {
      const held = new Subject<AssistantStatus>();
      api.status = held;
      const { fixture, find, input } = render(1440);
      find('.on-the-page')!.focus();
      held.next(fakeStatus());
      fixture.detectChanges();
      expect(input()).not.toBeNull();
      expect(document.activeElement).toBe(find('.on-the-page'));
    });
  });

  describe('after Got it', () => {
    function pressGotIt() {
      const held = new Subject<unknown>();
      api.acknowledged = held;
      api.status = of(fakeStatus({ notice: { needed: true, version: 11, text: 'Read me.' } }));
      const rendered = render(1440);
      Array.from(rendered.element.querySelectorAll('button'))
        .find((one) => one.textContent?.trim() === 'Got it')!.click();
      rendered.fixture.detectChanges();
      return { ...rendered, held };
    }

    it('leaves the focus on the page when they went there before it was recorded', () => {
      const { fixture, find, input, held } = pressGotIt();
      find('.on-the-page')!.focus();
      held.next({});
      fixture.detectChanges();
      expect((input() as HTMLTextAreaElement).disabled).toBeFalse();
      expect(document.activeElement).toBe(find('.on-the-page'));
    });

    it("leaves the focus on the page when it couldn't be recorded", () => {
      const { fixture, find, element, held } = pressGotIt();
      find('.on-the-page')!.focus();
      held.error({ status: 500 });
      fixture.detectChanges();
      expect(element.textContent).toContain('went wrong');
      expect(document.activeElement).toBe(find('.on-the-page'));
    });

    it('moves the focus to the input, or back to the notice, when they stayed', () => {
      const { fixture, element, input, held } = pressGotIt();
      held.error({ status: 500 });
      fixture.detectChanges();
      expect(document.activeElement?.textContent?.trim()).toBe('Before you start');
      const again = new Subject<unknown>();
      api.acknowledged = again;
      Array.from(element.querySelectorAll('button')).find((one) => one.textContent?.trim() === 'Got it')!.click();
      fixture.detectChanges();
      again.next({});
      fixture.detectChanges();
      expect(document.activeElement).toBe(input());
    });
  });

  it('keeps the focus when a message is refused and the input goes', () => {
    const { fixture, host, input } = render(1440);
    const assistant = TestBed.inject(AssistantService);
    const send = () => {
      input()!.focus();
      assistant.draft.set('Hi');
      assistant.sendDraft();
      fixture.detectChanges();
    };
    api.reply = httpError(409, 'assistant_notice_required');
    api.status = of(fakeStatus({ notice: { needed: true, version: 21, text: 'New.' } }));
    send();
    expect(document.activeElement?.textContent?.trim()).toBe('Before you start');
    assistant.acknowledgeNotice();
    fixture.detectChanges();
    expect(document.activeElement).toBe(input());
    api.reply = httpError(403, 'assistant_unavailable');
    send();
    expect(host.textContent).toContain("isn't available to you");
    expect(host.contains(document.activeElement)).toBeTrue();
  });

  it('closes at sign-out, and loads for whoever signs in next', () => {
    const { fixture, dock, launcher, input } = render(1440);
    const assistant = TestBed.inject(AssistantService);
    assistant.reset();
    fixture.detectChanges();
    expect(dock.isOpen()).toBeFalse();
    api.status = of(fakeStatus({ display_name: 'Guide' }));
    launcher()!.click();
    fixture.detectChanges();
    expect(input()).not.toBeNull();
    expect(assistant.displayName()).toBe('Guide');
    dock.setViewport({ width: 390, height: 800 });
    dock.stepAside();
    assistant.reset();
    fixture.detectChanges();
    expect(launcher()?.textContent?.trim()).toBe('Help');
  });

  it("leaves Esc to the page when the keyboard is there, unless it's a sheet", () => {
    const { fixture, dock, find, key } = render(1440);
    const onThePage = find('.on-the-page')!;
    onThePage.focus();
    key(onThePage, 'Escape');
    expect(dock.isOpen()).toBeTrue();
    dock.setViewport({ width: 390, height: 800 });
    fixture.detectChanges();
    key(document.body, 'Escape');
    expect(dock.isOpen()).toBeFalse();
  });

  it('stays open on an Esc that something inside has used', () => {
    const { dock, input, key } = render(1440);
    const use = (event: Event) => event.preventDefault();
    input()!.addEventListener('keydown', use);
    key(input()!, 'Escape');
    expect(dock.isOpen()).toBeTrue();
    input()!.removeEventListener('keydown', use);
    key(input()!, 'Escape');
    expect(dock.isOpen()).toBeFalse();
  });

  it("stays open as a sheet on an Esc in a dialog over it, even one that doesn't close", () => {
    const { fixture, dock, key } = render(390);
    const dialog = TestBed.inject(MatDialog).open(DialogComponent, { disableClose: true });
    fixture.detectChanges();
    const event = key(document.querySelector('hw-over-the-sheet button')!, 'Escape');
    expect(event.defaultPrevented).toBeFalse();
    expect(dock.isOpen()).toBeTrue();
    dialog.close();
    fixture.detectChanges();
    key(document.body, 'Escape');
    expect(dock.isOpen()).toBeFalse();
  });

  it("stays open on an Esc that drops an input method's word", () => {
    const { dock, input, key } = render(1440);
    key(input()!, 'Escape', { isComposing: true });
    expect(dock.isOpen()).toBeTrue();
  });

  it('starts a new conversation, and not while one is being answered', () => {
    const { fixture, labelled, input } = render(1440);
    const assistant = TestBed.inject(AssistantService);
    assistant.draft.set('Hi');
    assistant.sendDraft();
    fixture.detectChanges();
    expect(assistant.entries().length).toBe(2);
    labelled('New conversation')!.click();
    fixture.detectChanges();
    expect(assistant.entries()).toEqual([]);
    expect(document.activeElement).toBe(input());
  });

  it('keeps the conversation and what was being typed while it is closed', () => {
    api.reply = of(fakeReply({ text: 'At 2 PM.' }));
    const { fixture, dock, element, input } = render(1440);
    const assistant = TestBed.inject(AssistantService);
    assistant.draft.set('When?');
    assistant.sendDraft();
    assistant.draft.set('And');
    dock.close();
    fixture.detectChanges();
    dock.open();
    fixture.detectChanges();
    expect(element.querySelector('[role=log]')?.textContent).toContain('At 2 PM.');
    expect((input() as HTMLTextAreaElement).value).toBe('And');
    expect(api.named('getStatus').length).toBe(1);
  });

  it('has a label or words, and room for a finger, on every control', () => {
    api.status = of(fakeStatus());
    const { element } = render(1280);
    for (const control of Array.from(element.querySelectorAll<HTMLElement>('section button'))) {
      const name = control.getAttribute('aria-label') ?? control.textContent?.trim();
      expect(name).toBeTruthy();
      const { width, height } = control.getBoundingClientRect();
      expect(Math.min(width, height)).withContext(name!).toBeGreaterThanOrEqual(44);
    }
  });
});
