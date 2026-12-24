import { Component, viewChild } from '@angular/core';
import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { Subject, of } from 'rxjs';

import { FakeAdapters, FakeAssistantApi, NOTICE_TEXT, fakeReply, fakeStatus, httpError } from '../assistant-fakes';
import { ASSISTANT_API, ASSISTANT_NAVIGATION } from '../assistant-tokens';
import { ASSISTANT_CARD_LIFE_MS, AssistantService } from '../assistant.service';
import { AssistantReply, AssistantStatus } from '../assistant.types';
import { ASSISTANT_LIMIT_CHECK_MS, AssistantPanelComponent } from './assistant-panel.component';

@Component({
  selector: 'hw-panel-host',
  imports: [AssistantPanelComponent],
  template: '<div class="frame"><hw-assistant-panel [privacyPolicyUrl]="privacy"></hw-assistant-panel></div>',
  styles: '.frame { display: flex; flex-direction: column; width: 390px; height: 600px; font-size: 12px; }',
})
class HostComponent {
  privacy: string | null = null;
  readonly panel = viewChild.required(AssistantPanelComponent);
}

describe('AssistantPanelComponent', () => {
  const NEEDED = { needed: true, version: 11, text: NOTICE_TEXT };
  let api: FakeAssistantApi;

  beforeEach(() => {
    localStorage.clear();
    api = new FakeAssistantApi();
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        { provide: ASSISTANT_API, useValue: api },
        { provide: ASSISTANT_NAVIGATION, useValue: new FakeAdapters() },
      ],
    });
  });

  afterEach(() => localStorage.clear());

  function render(status: Partial<AssistantStatus> = {}, privacy: string | null = null) {
    api.status = of(fakeStatus(status));
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.privacy = privacy;
    fixture.autoDetectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const find = <T extends HTMLElement>(selector: string) => element.querySelector<T>(selector);
    const input = () => find<HTMLTextAreaElement>('#hw-assistant-input')!;
    const button = (label: string) =>
      Array.from(element.querySelectorAll('button')).find((one) => one.textContent?.trim() === label);
    const words = (name: string) => find(`[data-test="${name}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const type = (text: string) => {
      input().value = text;
      input().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const press = (init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true, ...init });
      input().dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    const ask = (text: string) => {
      type(text);
      press();
    };
    return { fixture, element, find, input, button, words, type, press, ask,
      panel: fixture.componentInstance.panel(), assistant: TestBed.inject(AssistantService) };
  }

  describe('the notice', () => {
    it('fills the panel with the input off, until Got it', () => {
      const { fixture, element, find, input, button } = render({ notice: NEEDED });
      const paragraphs = Array.from(element.querySelectorAll('[data-test="notice-paragraph"]'), (one) => one.textContent);
      expect(paragraphs).toEqual(NOTICE_TEXT.split('\n\n'));
      expect(input().disabled).toBeTrue();
      expect(find('[role=log]')).toBeNull();

      button('Got it')!.click();
      fixture.detectChanges();
      expect(api.named('acknowledgeNotice')).toEqual([['acknowledgeNotice', 11]]);
      expect(button('Got it')).toBeUndefined();
      expect(input().disabled).toBeFalse();
      expect(document.activeElement).toBe(input());
    });

    it('is not shown again after Got it, until its version changes', () => {
      expect(render().button('Got it')).toBeUndefined();
      TestBed.inject(AssistantService).reset();
      const { button } = render({ notice: { needed: true, version: 21, text: 'New words' } });
      expect(button('Got it')).toBeDefined();
    });

    it("and the footer show the studio's retention days", () => {
      const { element, words } = render({ notice: NEEDED });
      expect(element.querySelector('section')!.textContent).toContain('kept for 45 days');
      expect(words('footer')).toBe('AI answers can be wrong. Check before you pay. '
        + 'Conversations are kept for 45 days and processed by Amazon Bedrock.');
    });

    it('takes the focus when it opens', () => {
      const { fixture, find, panel } = render({ notice: NEEDED });
      panel.focus();
      fixture.detectChanges();
      expect(document.activeElement).toBe(find('#hw-assistant-notice-title'));
    });
  });

  describe('the footer', () => {
    it('names whoever the server sends messages to, and nobody for its stand-in', () => {
      const by: [number, string][] = [
        [10, 'for 1 day.'], [11, 'by Amazon Bedrock.'],
        [22, 'by Anthropic, through Amazon Web Services.'], [13, 'by Anthropic.'],
      ];
      for (const [version, end] of by) {
        TestBed.inject(AssistantService).reset();
        const { words } = render({ retention_days: 1, notice: { needed: false, version, text: '' } });
        expect(words('footer')).withContext(String(version)).toMatch(new RegExp(`${end}$`));
      }
    });

    it('links to the privacy policy once there is one', () => {
      expect(render().find('a')).toBeNull();
      const link = render({}, '/privacy').find<HTMLAnchorElement>('a')!;
      expect(link.getAttribute('href')).toBe('/privacy');
      expect(link.textContent).toBe('Privacy policy');
    });
  });

  it('shows what was said, the steps and the choices', () => {
    api.reply = of(fakeReply({
      text: 'At **2 PM**.', steps: ['Looked up openings', 'Offered choices'],
      actions: [{ type: 'show_choices', choices: ['2 PM', '3 PM'] }],
    }));
    const { element, button, words, ask } = render();
    ask('When?\nToday');
    const log = element.querySelector('[role=log]')!;
    expect(log.querySelector('.assistant-panel__said')?.textContent).toBe('When?\nToday');
    expect(log.querySelector('strong')?.textContent).toBe('2 PM');
    expect(words('steps')).toBe('Looked up openings · Offered choices');
    button('3 PM')!.click();
    expect(api.named('sendMessage')[1][2]).toBe('3 PM');
    expect(document.activeElement).toBe(log);
  });

  it('shows HTML in a reply, and in a message, as text', () => {
    const html = '<img src=x onerror=alert(1)>';
    api.reply = of(fakeReply({ text: html, steps: [html] }));
    const { element, ask } = render();
    ask(html);
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('[role=log]')!.textContent!.split(html).length).toBe(4);
  });

  it('confirms a card with one call, even when double-tapped', () => {
    api.reply = of(fakeReply({ text: '', card: { action_id: 5, card: { title: 'Change it' }, expires_us: 0 } }));
    const held = new Subject<AssistantReply>();
    api.answered = held;
    const { fixture, element, button, ask } = render();
    ask('Change it');
    const confirm = button('Confirm')!;
    confirm.click();
    confirm.click();
    fixture.detectChanges();
    confirm.click();
    expect(api.named('confirmAction').length).toBe(1);
    held.next(fakeReply({ text: 'Changed.', answered_card: { status: 'done', message: '' } }));
    fixture.detectChanges();
    expect(element.querySelector('[data-test="card-status"]')?.textContent).toBe('Done');
    expect(button('Confirm')).toBeUndefined();
    // The button has gone, but the keyboard's place hasn't.
    expect(document.activeElement).toBe(element.querySelector('[role=log]'));
    TestBed.inject(AssistantService).reset();
  });

  it('sends feedback on a reply', () => {
    const { element, ask } = render();
    ask('Hi');
    element.querySelector<HTMLButtonElement>('[aria-label="Good answer"]')!.click();
    expect(api.named('sendFeedback')).toEqual([['sendFeedback', 100, 'up', '']]);
  });

  describe('keeps the focus in the conversation', () => {
    function writeNote({ element, find, button, fixture, ask }: ReturnType<typeof render>) {
      ask('Hi');
      element.querySelector<HTMLButtonElement>('[aria-label="Bad answer"]')!.click();
      fixture.detectChanges();
      const note = find<HTMLTextAreaElement>('hw-assistant-feedback textarea')!;
      note.value = 'Wrong price';
      note.focus();
      return { note, send: button('Send feedback')! };
    }

    it('when a note has been sent and its form goes', async () => {
      const rendered = render();
      const { fixture, element, find } = rendered;
      const { send } = writeNote(rendered);
      const held = new Subject<unknown>();
      api.rated = held;
      send.focus();
      send.click();
      fixture.detectChanges();
      expect(document.activeElement).toBe(send);
      held.next({});
      await fixture.whenStable();
      expect(element.textContent).toContain("Thanks, that's been sent.");
      expect(document.activeElement).toBe(find('[role=log]'));
    });

    it("when a thumbs down couldn't be saved and the note's form goes", async () => {
      const held = new Subject<unknown>();
      api.rated = held;
      const rendered = render();
      const { fixture, find } = rendered;
      const { note } = writeNote(rendered);
      expect(document.activeElement).toBe(note);
      held.error({ status: 500 });
      await fixture.whenStable();
      expect(find('hw-assistant-feedback textarea')).toBeNull();
      expect(document.activeElement).toBe(find('[role=log]'));
    });

    it('when a card expires and its buttons go', fakeAsync(() => {
      api.reply = of(fakeReply({ text: '', card: { action_id: 5, card: { title: 'Change it' }, expires_us: 0 } }));
      const { fixture, find, button, words, ask } = render();
      ask('Change it');
      button('Confirm')!.focus();
      tick(ASSISTANT_CARD_LIFE_MS);
      fixture.detectChanges();
      expect(words('card-status')).toContain('This has expired.');
      expect(document.activeElement).toBe(find('[role=log]'));
      TestBed.inject(AssistantService).reset();
      flush();
    }));

    it("but doesn't take it from the input", async () => {
      const rendered = render();
      const { fixture, input } = rendered;
      const { send } = writeNote(rendered);
      const held = new Subject<unknown>();
      api.rated = held;
      send.click();
      input().focus();
      held.next({});
      await fixture.whenStable();
      expect(document.activeElement).toBe(input());
    });
  });

  describe('the input', () => {
    it('sends on Enter, and starts a line on Shift+Enter', () => {
      const { input, type, press } = render();
      type('Hi');
      expect(press({ shiftKey: true }).defaultPrevented).toBeFalse();
      expect(press({ isComposing: true }).defaultPrevented).toBeFalse();
      expect(api.named('sendMessage')).toEqual([]);
      expect(press().defaultPrevented).toBeTrue();
      expect(api.named('sendMessage')[0][2]).toBe('Hi');
      expect(input().value).toBe('');
    });

    it("doesn't send on the Enter that picks an input method's word in Safari", () => {
      const { input, type, press } = render();
      type('こんにちは');
      // Safari has ended the composition by then, and only the key code tells.
      expect(press({ isComposing: false, keyCode: 229 }).defaultPrevented).toBeFalse();
      expect(api.named('sendMessage')).toEqual([]);
      expect(input().value).toBe('こんにちは');
      press({ keyCode: 13 });
      expect(api.named('sendMessage')[0][2]).toBe('こんにちは');
    });

    it('sends with its button, which is off when there is nothing to send', () => {
      const { button, type } = render();
      expect(button('Send')!.getAttribute('aria-disabled')).toBe('true');
      type('Hi');
      expect(button('Send')!.getAttribute('aria-disabled')).not.toBe('true');
      button('Send')!.click();
      expect(api.named('sendMessage').length).toBe(1);
    });

    it('counts near the limit, and sends nothing over it', () => {
      const { words, input, type, press } = render();
      type('a'.repeat(1799));
      expect(words('counter')).toBe('');
      type('a'.repeat(1800));
      expect(words('counter')).toBe('1,800 of 2,000 characters');
      type('a'.repeat(2001));
      expect(words('counter')).toBe('2,001 of 2,000 characters');
      expect(input().getAttribute('aria-invalid')).toBe('true');
      press();
      expect(api.named('sendMessage')).toEqual([]);
    });

    it('has text of at least 16 px, in a panel with smaller', () => {
      expect(parseFloat(getComputedStyle(render().input()).fontSize)).toBeGreaterThanOrEqual(16);
    });

    it('has a label', () => {
      const { find } = render();
      expect(find('label[for="hw-assistant-input"]')?.textContent).toBe('Your message');
    });
  });

  it('says it is thinking, for how long, and that it still is at 15 seconds', fakeAsync(() => {
    const held = new Subject<AssistantReply>();
    api.reply = held;
    const { fixture, words, ask, find } = render();
    ask('Hi');
    tick();
    expect(words('working')).toBe('Thinking… 0 s');
    // Only the words are read out, not every second.
    expect(find('[data-test="working"] [role=status]')?.textContent).toBe('Thinking…');
    tick(14_000);
    fixture.detectChanges();
    expect(words('working')).toBe('Thinking… 14 s');
    tick(1000);
    fixture.detectChanges();
    expect(words('working')).toBe('Still working… 15 s');
    held.next(fakeReply());
    fixture.detectChanges();
    expect(words('working')).toBe('');
    flush();
  }));

  it('says what went wrong, and keeps the message', () => {
    api.reply = httpError(503, 'assistant_busy');
    const { find, input, ask } = render();
    ask('Hi');
    expect(find('[role=alert]')?.textContent).toBe('Busy, try again in a moment.');
    expect(input().value).toBe('Hi');
  });

  it('says when few messages are left, or none', () => {
    const cases: [Partial<AssistantStatus>, string][] = [
      [{ messages_left: 6 }, ''],
      [{ messages_left: 5 }, '5 messages left.'],
      [{ messages_left: 1 }, '1 message left.'],
      [{ messages_left: 0 }, 'That was your last message for now.'],
      [{ limit: { limit: 'budget', message: 'The helpdesk is resting. More on the 1st.' } }, 'The helpdesk is resting. More on the 1st.'],
      [{ limit: { limit: 'still_answering', message: 'Still answering.' } }, ''],
    ];
    for (const [status, words] of cases) {
      TestBed.inject(AssistantService).reset();
      expect(render({ messages_left: undefined, ...status }).words('limit')).toBe(words);
    }
  });

  it('says so under the answer to their last message', () => {
    api.reply = of(fakeReply({ messages_left: 0 }));
    const { words, ask } = render({ messages_left: 1 });
    ask('Hi');
    expect(words('limit')).toBe('That was your last message for now.');
  });

  describe('a limit that has been raised', () => {
    const RESTING = { limit: 'budget', message: 'The helpdesk is resting for the rest of the month. More on the 1st.' };
    const statusCalls = () => api.named('getStatus').length;
    const resting = () => {
      const made = render({ limit: RESTING, messages_left: 0 });
      expect(made.words('limit')).toBe(RESTING.message);
      api.status = of(fakeStatus());
      return made;
    };

    it('is no longer spoken of after a while, with nothing done in the panel', fakeAsync(() => {
      const { fixture, words } = resting();
      tick(ASSISTANT_LIMIT_CHECK_MS - 1);
      expect(words('limit')).toBe(RESTING.message);
      tick(1);
      fixture.detectChanges();
      expect(words('limit')).toBe('');
      // And it stops asking.
      tick(ASSISTANT_LIMIT_CHECK_MS * 3);
      expect(statusCalls()).toBe(2);
      fixture.destroy();
    }));

    it('is no longer spoken of when the keyboard comes into the panel', () => {
      const { fixture, element, input, words } = resting();
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      outside.focus();
      input().focus();
      fixture.detectChanges();
      expect(words('limit')).toBe('');
      expect(document.activeElement).toBe(input());
      expect(element.querySelector('[role=alert]')?.textContent).toBe('');
      outside.remove();
      fixture.destroy();
    });

    it('is not asked about as the keyboard moves inside the panel', () => {
      const { fixture, input, button } = render({ limit: RESTING });
      input().focus();
      const asked = statusCalls();
      button('Send')!.focus();
      input().focus();
      expect(statusCalls()).toBe(asked);
      fixture.destroy();
    });

    it('is no longer spoken of when they come back to the window', () => {
      const { fixture, words } = resting();
      window.dispatchEvent(new Event('focus'));
      fixture.detectChanges();
      expect(words('limit')).toBe('');
      fixture.destroy();
    });

    it('is no longer spoken of when they come back to the tab', () => {
      const { fixture, words } = resting();
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      expect(words('limit')).toBe('');
      fixture.destroy();
    });

    it('is not asked about behind another tab', fakeAsync(() => {
      const { fixture, words } = resting();
      const visibility = spyOnProperty(document, 'visibilityState').and.returnValue('hidden');
      tick(ASSISTANT_LIMIT_CHECK_MS);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(statusCalls()).toBe(1);
      visibility.and.returnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      expect(words('limit')).toBe('');
      fixture.destroy();
    }));

    it('is no longer spoken of when the panel is opened again', () => {
      const first = resting();
      first.fixture.destroy();
      const second = TestBed.createComponent(HostComponent);
      second.autoDetectChanges();
      const limit = (second.nativeElement as HTMLElement).querySelector('[data-test="limit"]');
      expect(limit).toBeNull();
      expect(statusCalls()).toBe(2);
      second.destroy();
    });

    it('is spoken of once while it holds, after it turned a message away', fakeAsync(() => {
      api.reply = httpError(429, 'assistant_limit', RESTING.message);
      const { fixture, element, find, ask } = render();
      ask('Hi');
      const said = () => element.textContent!.split(RESTING.message).length - 1;
      expect(said()).toBe(1);
      api.status = of(fakeStatus({ limit: RESTING, messages_left: 0 }));
      tick(ASSISTANT_LIMIT_CHECK_MS);
      fixture.detectChanges();
      expect(statusCalls()).toBe(2);
      expect(find('[role=alert]')?.textContent).toBe(RESTING.message);
      expect(said()).toBe(1);
      expect(find('[data-test="limit"]')).toBeNull();
      // Raised: nothing is said of it any more.
      api.status = of(fakeStatus());
      tick(ASSISTANT_LIMIT_CHECK_MS);
      fixture.detectChanges();
      expect(said()).toBe(0);
      fixture.destroy();
    }));

    it('asks nothing while there is no limit', fakeAsync(() => {
      const { fixture, input } = render();
      window.dispatchEvent(new Event('focus'));
      input().focus();
      tick(ASSISTANT_LIMIT_CHECK_MS * 2);
      expect(statusCalls()).toBe(1);
      fixture.destroy();
    }));

    it('stops asking when the panel closes', fakeAsync(() => {
      const { fixture } = render({ limit: RESTING });
      fixture.destroy();
      tick(ASSISTANT_LIMIT_CHECK_MS * 2);
      window.dispatchEvent(new Event('focus'));
      expect(statusCalls()).toBe(1);
    }));
  });

  it('says when it could not be loaded, and tries again', () => {
    const { fixture, element, button, assistant } = render();
    assistant.reset();
    api.status = httpError(500);
    assistant.start();
    fixture.detectChanges();
    expect(element.textContent).toContain("couldn't be loaded");
    api.status = of(fakeStatus());
    button('Try again')!.click();
    fixture.detectChanges();
    expect(element.querySelector('[role=log]')).not.toBeNull();
  });

  it('says when it is not for them, with nothing to type in', () => {
    api.status = of({ available: false });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain("isn't available to you");
    expect(fixture.nativeElement.querySelector('textarea')).toBeNull();
  });

  it('shows a long answer from its start, under the question', async () => {
    api.reply = of(fakeReply({ text: Array.from({ length: 80 }, (_, i) => `Line ${i}`).join('\n\n') }));
    const { fixture, find, ask } = render();
    ask('First');
    ask('Second');
    await fixture.whenStable();
    const log = find('[role=log]')!;
    const asked = Array.from(log.querySelectorAll<HTMLElement>('.assistant-panel__entry--user')).at(-1)!;
    expect(asked.textContent).toContain('Second');
    const gap = asked.getBoundingClientRect().top - log.getBoundingClientRect().top;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(40);
  });

  it('fits a 320 px phone, whatever is in it', () => {
    const long = 'w'.repeat(300);
    api.reply = of(fakeReply({
      text: `${long}\n\n- \`${long}\``, steps: [long],
      actions: [{ type: 'show_choices', choices: ['Tuesday December 29 at 2:00 PM, Caleb S', 'b'] }],
      card: { action_id: 5, expires_us: 0, card: { title: long, lines: [long], message: long, notifies: [long] } },
    }));
    const { fixture, element, find, ask } = render();
    const frame = find('.frame')!;
    frame.style.width = '320px';
    ask(long);
    fixture.detectChanges();
    const right = frame.getBoundingClientRect().right;
    for (const one of Array.from(element.querySelectorAll('button, p, li, h3, textarea, blockquote'))) {
      expect(one.getBoundingClientRect().right).withContext(one.outerHTML.slice(0, 80)).toBeLessThanOrEqual(right);
    }
    expect(find('[role=log]')!.scrollWidth).toBeLessThanOrEqual(320);
    TestBed.inject(AssistantService).reset();
  });

  it('has tap targets of at least 44 px, and scrolls inside itself', () => {
    api.reply = of(fakeReply({ actions: [{ type: 'show_choices', choices: ['a', 'b'] }] }));
    const { element, find, ask } = render();
    ask('Hi');
    for (const button of Array.from(element.querySelectorAll('button'))) {
      const { width, height } = button.getBoundingClientRect();
      expect(Math.min(width, height)).withContext(button.textContent!).toBeGreaterThanOrEqual(44);
    }
    expect(getComputedStyle(find('[role=log]')!).overflowY).toBe('auto');
  });

  it('has a Privacy policy link a finger can tap, under the message box and in the notice', () => {
    const { element } = render({ notice: { needed: true, version: 11, text: NOTICE_TEXT } }, '/privacy');
    const links = Array.from(element.querySelectorAll('a'));
    expect(links.map((link) => link.closest('section, [data-test="footer"]')?.tagName)).toEqual(['SECTION', 'P']);
    for (const link of links) {
      const { width, height } = link.getBoundingClientRect();
      expect(Math.min(width, height)).withContext(link.parentElement!.className).toBeGreaterThanOrEqual(44);
    }
  });
});
