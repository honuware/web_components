import { TestBed } from '@angular/core/testing';

import { AssistantReplyEntry } from '../assistant.service';
import { AssistantFeedbackComponent } from './assistant-feedback.component';

describe('AssistantFeedbackComponent', () => {
  const ENTRY: AssistantReplyEntry = {
    kind: 'reply', key: 1, messageId: 100, text: 'Hello', steps: [], choices: [], feedback: null,
    savingFeedback: false, noteSent: false,
  };

  function render(changes: Partial<AssistantReplyEntry> = {}, shareFlagged = true) {
    const fixture = TestBed.createComponent(AssistantFeedbackComponent);
    let entry = { ...ENTRY, ...changes };
    const set = (more: Partial<AssistantReplyEntry>) => {
      entry = { ...entry, ...more };
      fixture.componentRef.setInput('entry', entry);
      fixture.detectChanges();
    };
    const rated: unknown[] = [];
    fixture.componentRef.setInput('shareFlagged', shareFlagged);
    fixture.componentInstance.rated.subscribe((one) => {
      rated.push([one.feedback, one.note]);
      set({ feedback: one.feedback, noteSent: one.note !== '' });
    });
    set({});
    const element = fixture.nativeElement as HTMLElement;
    const thumb = (label: string) => element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
    const note = () => element.querySelector('textarea');
    const submit = () => {
      element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();
    };
    return { element, rated, thumb, note, submit };
  }

  it('sends a thumb, shows which is on, and takes it back when pressed again', () => {
    const { rated, thumb } = render();
    thumb('Good answer').click();
    expect(thumb('Good answer').getAttribute('aria-pressed')).toBe('true');
    expect(thumb('Bad answer').getAttribute('aria-pressed')).toBe('false');
    thumb('Good answer').click();
    expect(rated).toEqual([['up', ''], [null, '']]);
  });

  it('asks what went wrong after a thumbs down, and says who may read it', () => {
    const { element, rated, thumb, note, submit } = render();
    expect(note()).toBeNull();
    thumb('Bad answer').click();
    expect(element.querySelector('label')?.textContent).toBe('What went wrong? (optional)');
    expect(element.textContent).toContain("The studio's admins can read conversations you flag.");
    submit();
    note()!.value = 'Wrong price';
    submit();
    expect(rated).toEqual([['down', ''], ['down', 'Wrong price']]);
    expect(note()).toBeNull();
    expect(element.textContent).toContain("Thanks, that's been sent.");
  });

  it("says nothing of admins when the studio doesn't share flagged conversations", () => {
    const { element, thumb } = render({}, false);
    thumb('Bad answer').click();
    expect(element.textContent).not.toContain('admins');
  });

  it("doesn't ask again about an old thumbs down", () => {
    expect(render({ feedback: 'down' }).note()).toBeNull();
  });

  it('sends nothing while one is being saved', () => {
    const { rated, thumb } = render({ savingFeedback: true });
    thumb('Good answer').click();
    expect(rated).toEqual([]);
  });

  it('has thumbs big enough for a finger, and a note a phone does not zoom to', () => {
    const { thumb, note } = render();
    const { width, height } = thumb('Good answer').getBoundingClientRect();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    thumb('Bad answer').click();
    expect(parseFloat(getComputedStyle(note()!).fontSize)).toBeGreaterThanOrEqual(16);
  });
});
