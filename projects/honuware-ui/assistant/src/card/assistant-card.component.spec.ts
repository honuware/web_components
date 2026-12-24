import { TestBed } from '@angular/core/testing';

import { AssistantCardEntry } from '../assistant.service';
import { readCard } from '../assistant.types';
import { AssistantCardComponent } from './assistant-card.component';

describe('AssistantCardComponent', () => {
  function render(changes: Partial<AssistantCardEntry> = {}, card: object = { title: 'Change it' }) {
    const fixture = TestBed.createComponent(AssistantCardComponent);
    fixture.componentRef.setInput('entry', {
      kind: 'card', key: 1, actionId: 5, card: readCard(card), state: 'waiting', message: '',
      expiresAtMs: 0, ...changes,
    } satisfies AssistantCardEntry);
    const pressed: string[] = [];
    fixture.componentInstance.confirmed.subscribe(() => pressed.push('confirm'));
    fixture.componentInstance.cancelled.subscribe(() => pressed.push('cancel'));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const buttons = () => Array.from(element.querySelectorAll('button'));
    const list = (name: string) =>
      Array.from(element.querySelectorAll(`[data-test="${name}"] li`), (one) => one.textContent);
    const status = () => element.querySelector('[data-test="card-status"]')!.textContent;
    return { fixture, element, buttons, list, status, pressed };
  }

  it('says what will happen, to what and who hears of it, as text', () => {
    const { element, list } = render({}, {
      title: 'Close <b>3</b> classes', lines: ['They close.'], notifies: ['Ana', 'Ben'],
      message: 'We are closed.', affected: ['Mon'], unaffected: ['Tue, 2 booked'],
    });
    expect(element.querySelector('h3')?.textContent).toBe('Close <b>3</b> classes');
    expect(element.textContent).toContain('They close.');
    expect(list('affected')).toEqual(['Mon']);
    expect(list('unaffected')).toEqual(['Tue, 2 booked']);
    expect(list('notifies')).toEqual(['Ana', 'Ben']);
    expect(element.querySelector('blockquote')?.textContent).toBe('We are closed.');
    expect(element.querySelector('[role=group]')?.getAttribute('aria-labelledby'))
      .toBe(element.querySelector('h3')!.id);
  });

  it('keeps the line breaks of a text the server sends as one', () => {
    const height = (words: string) =>
      render({}, { title: 'Send it', lines: [words] }).element
        .querySelector('.assistant-card__line')!.getBoundingClientRect().height;
    const one = height('Kind');
    expect(one).toBeGreaterThan(0);
    // Five short lines, one of them blank: they'd fit on one line without their breaks.
    expect(height('Kind\nPage\nWords\n\nFrom')).toBeCloseTo(5 * one, 0);
  });

  it('leaves out the headings with nothing under them', () => {
    expect(render().element.querySelectorAll('p:not(:empty), ul, blockquote').length).toBe(0);
  });

  it('asks, with buttons big enough for a finger', () => {
    const { buttons, pressed } = render();
    expect(buttons().map((one) => one.textContent?.trim())).toEqual(['Confirm', 'Cancel']);
    for (const button of buttons()) {
      expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      button.click();
    }
    expect(pressed).toEqual(['confirm', 'cancel']);
  });

  it('keeps the buttons in place, and off, while a turn is on its way', () => {
    const { fixture, buttons, status } = render({ state: 'working' });
    fixture.componentRef.setInput('canAnswer', false);
    fixture.detectChanges();
    expect(buttons().map((one) => one.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
    expect(buttons()[0].disabled).toBeFalse();
    expect(status()).toBe('Working on it…');
  });

  it('says what came of it, with nothing left to press', () => {
    const cases: [Partial<AssistantCardEntry>, string][] = [
      [{ state: 'done' }, 'Done'],
      [{ state: 'failed', message: 'The class is full.' }, 'The class is full.'],
      [{ state: 'failed' }, "The site wouldn't do this."],
      [{ state: 'cancelled' }, 'Cancelled'],
      [{ state: 'expired' }, 'This has expired. Ask again if you still want it.'],
      [{ state: 'closed', message: 'This was already answered.' }, 'This was already answered.'],
    ];
    for (const [changes, words] of cases) {
      const { buttons, status } = render(changes);
      expect(status()).toBe(words);
      expect(buttons()).toEqual([]);
    }
  });
});
