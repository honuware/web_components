import { Component } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Observable, Subject, of, throwError } from 'rxjs';
import { PasswordRules } from '@honuware/ui/access';

import { AuthService } from '../auth.service';
import {
  NewPasswordFieldComponent,
  STRENGTH_ANNOUNCEMENT_INTERVAL_MS,
} from './new-password-field.component';
import { PasswordScorer, PasswordStrengthMeter } from './password-strength-meter';

@Component({
  selector: 'hw-test-page',
  standalone: true,
  imports: [ReactiveFormsModule, NewPasswordFieldComponent],
  template: `
    <hw-new-password-field [formControl]="control" label="Password" inputId="password"
      [emailAddress]="email" [firstName]="firstName" [lastName]="lastName"
      [(serverRefusal)]="refusal" [(shown)]="shown" />
    <button id="send" [disabled]="control.invalid">Send</button>`,
})
class TestPageComponent {
  control = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  email = '';
  firstName = '';
  lastName = '';
  refusal = '';
  shown = false;
}

/** The field named in a form's group, as the pages have it. */
@Component({
  selector: 'hw-test-named-page',
  standalone: true,
  imports: [ReactiveFormsModule, NewPasswordFieldComponent],
  template: `
    <form [formGroup]="form">
      <hw-new-password-field formControlName="needed" inputId="needed" />
      <hw-new-password-field formControlName="optional" inputId="optional" />
    </form>`,
})
class TestNamedPageComponent {
  form = new FormGroup({
    needed: new FormControl('', [Validators.required]),
    optional: new FormControl(''),
  });
}

describe('NewPasswordFieldComponent', () => {
  const defaults: PasswordRules = {
    min_length: 15, max_length: 128, require_mix: false, check_leaked: true,
  };
  let fixture: ComponentFixture<TestPageComponent>;
  let meter: jasmine.SpyObj<PasswordStrengthMeter>;
  let scored: { password: string; about: string[] }[];

  // By length, so a test can say what it wants: 1 weak, 2 fair, 3 good, 4 strong.
  const byLength: PasswordScorer = (password, about) => {
    scored.push({ password, about });
    return (['Weak', 'Fair', 'Good', 'Strong'] as const)[Math.min(password.length, 4) - 1];
  };

  function render(
    rules: Observable<PasswordRules> = of(defaults), set: Partial<TestPageComponent> = {},
  ): void {
    scored = [];
    meter = jasmine.createSpyObj<PasswordStrengthMeter>('PasswordStrengthMeter', ['load']);
    meter.load.and.resolveTo(byLength);
    TestBed.configureTestingModule({
      imports: [TestPageComponent, NoopAnimationsModule],
      providers: [
        { provide: AuthService, useValue: { passwordRules: () => rules } },
        { provide: PasswordStrengthMeter, useValue: meter },
      ],
    });
    fixture = TestBed.createComponent(TestPageComponent);
    Object.assign(fixture.componentInstance, set);
    fixture.detectChanges();
  }

  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  const input = () => find<HTMLInputElement>('#password')!;
  const text = (selector: string) => (find(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const send = () => find<HTMLButtonElement>('#send')!;

  function type(value: string): void {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function focus(): void {
    input().dispatchEvent(new Event('focus'));
    flushMicrotasks();
    fixture.detectChanges();
  }

  /** The rules shown, each with whether it has its tick. */
  function rules(): Record<string, boolean> {
    const lines = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.rules__line'));
    return Object.fromEntries(lines.map((line) => {
      const ticked = line.querySelector('mat-icon')!.textContent!.trim() === 'check_circle';
      expect(line.querySelector('.visually-hidden')!.textContent)
        .toBe(ticked ? 'Met:' : 'Not met yet:');
      return [line.querySelector('.rules__text')!.textContent!, ticked];
    }));
  }

  describe('as a form control', () => {
    it('gives and takes the value, and is dirty and touched as any field is', () => {
      render();
      const { control } = fixture.componentInstance;
      expect(control.dirty).toBeFalse();
      type('copper lantern walks');
      expect(control.value).toBe('copper lantern walks');
      expect(control.dirty).toBeTrue();

      expect(control.touched).toBeFalse();
      input().dispatchEvent(new Event('blur'));
      expect(control.touched).toBeTrue();

      control.setValue('set from outside');
      fixture.detectChanges();
      expect(input().value).toBe('set from outside');
      expect(rules()['At least 15 characters']).toBeTrue();

      control.disable();
      fixture.detectChanges();
      expect(input().disabled).toBeTrue();
      control.enable();
      fixture.detectChanges();
      expect(input().disabled).toBeFalse();
    });

    it('is marked wrong once somebody has left it with a rule not met', () => {
      render();
      const wrong = () => input().getAttribute('aria-invalid') === 'true'
        && find('mat-form-field')!.classList.contains('mat-form-field-invalid');
      type('short');
      expect(wrong()).toBeFalse();
      input().dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(wrong()).toBeTrue();
      type('copper lantern walks');
      expect(wrong()).toBeFalse();
    });

    it('is for a new password, of any length, by keyboard or pasted', () => {
      render();
      expect(text('mat-label')).toBe('Password');
      expect(input().getAttribute('autocomplete')).toBe('new-password');
      expect(input().hasAttribute('maxlength')).toBeFalse();
      expect(input().required).toBeTrue();
      const paste = new Event('paste', { cancelable: true, bubbles: true });
      input().dispatchEvent(paste);
      expect(paste.defaultPrevented).toBeFalse();
    });

    it('shows and hides what is typed, and tells the page', () => {
      render();
      const eye = find<HTMLButtonElement>('.password-toggle')!;
      expect(input().type).toBe('password');
      expect(eye.getAttribute('aria-label')).toBe('Show password');
      expect(eye.getAttribute('aria-pressed')).toBe('false');
      expect(eye.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
      expect(eye.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

      eye.click();
      fixture.detectChanges();
      expect(input().type).toBe('text');
      expect(eye.getAttribute('aria-pressed')).toBe('true');
      expect(fixture.componentInstance.shown).toBeTrue();
    });

    it('has an id of its own when the page gives none', () => {
      render();
      const own = () => {
        const field = TestBed.createComponent(NewPasswordFieldComponent);
        field.detectChanges();
        return (field.nativeElement as HTMLElement).querySelector('input')!.id;
      };
      const first = own();
      expect(first).toMatch(/^hw-new-password-\d+$/);
      expect(own()).not.toBe(first);
    });
  });

  describe('the rules', () => {
    it('ticks each rule once it is met, and the page can wait for them', () => {
      render();
      expect(rules()).toEqual({
        'At least 15 characters': false, 'Not your name or email address': false,
      });
      expect(text('.rules__advice')).toBe('Three or four random words make a good password.');

      type('short');
      expect(rules()).toEqual({
        'At least 15 characters': false, 'Not your name or email address': true,
      });
      expect(fixture.componentInstance.control.hasError('passwordRules')).toBeTrue();
      expect(send().disabled).toBeTrue();

      type('copper lantern walks');
      expect(rules()).toEqual({
        'At least 15 characters': true, 'Not your name or email address': true,
      });
      expect(send().disabled).toBeFalse();
    });

    it('has the mix when the server asks for it', () => {
      render(of({ ...defaults, require_mix: true }));
      type('copper lantern walks');
      expect(rules()['An upper-case letter, a number and a symbol']).toBeFalse();
      expect(send().disabled).toBeTrue();
      type('Copper lantern walks 7');
      expect(rules()['An upper-case letter, a number and a symbol']).toBeTrue();
      expect(send().disabled).toBeFalse();
    });

    it('checks again when a name changes', () => {
      render();
      type('copper lantern walks');
      expect(send().disabled).toBeFalse();

      for (const name of ['firstName', 'lastName', 'email'] as const) {
        fixture.componentInstance[name] = 'Lantern';
        fixture.changeDetectorRef.markForCheck();
        fixture.detectChanges();
        expect(rules()['Not your name or email address']).withContext(name).toBeFalse();
        expect(send().disabled).withContext(name).toBeTrue();

        fixture.componentInstance[name] = '';
        fixture.changeDetectorRef.markForCheck();
        fixture.detectChanges();
        expect(send().disabled).withContext(name).toBeFalse();
      }
    });

    it('applies them to what was typed before they arrived', () => {
      const answer = new Subject<PasswordRules>();
      render(answer);
      type('short');
      expect(send().disabled).toBeFalse();
      answer.next(defaults);
      fixture.detectChanges();
      expect(rules()['At least 15 characters']).toBeFalse();
      expect(send().disabled).toBeTrue();
    });

    it('shows none when they cannot be read, and leaves it to the server', () => {
      render(throwError(() => ({ status: 503 })));
      expect(find('[data-test="password-rules"]')).toBeNull();
      expect(input().hasAttribute('aria-describedby')).toBeFalse();
      type('short');
      expect(send().disabled).toBeFalse();
    });

    it('ties them to the field for a screen reader', () => {
      render();
      const list = find('[data-test="password-rules"]')!;
      expect(input().getAttribute('aria-describedby')!.split(' ')).toContain(list.id);
    });
  });

  describe('a refusal', () => {
    const refusal = "That's one of the most common passwords. Please choose another.";

    function refuse(): void {
      fixture.componentInstance.refusal = refusal;
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    }

    it("shows the server's words under the field, and keeps what was typed", () => {
      render();
      type('passwordpassword');
      refuse();
      expect(text('[data-test="password-refusal"]')).toBe(refusal);
      expect(input().value).toBe('passwordpassword');
      expect(input().getAttribute('aria-invalid')).toBe('true');
      const described = input().getAttribute('aria-describedby')!.split(' ');
      expect(described).toContain(find('mat-error')!.id);
      expect(described).toContain(find('[data-test="password-rules"]')!.id);
    });

    it('goes once something else is typed, and can come back the same', () => {
      render();
      type('passwordpassword');
      refuse();
      type('passwordpassword1');
      expect(find('[data-test="password-refusal"]')).toBeNull();
      expect(fixture.componentInstance.refusal).toBe('');
      refuse();
      expect(text('[data-test="password-refusal"]')).toBe(refusal);
    });
  });

  describe('the meter', () => {
    const announced = () => text('[data-test="password-strength-announcement"]');
    const word = () => text('.meter__word');
    const filled = () => fixture.nativeElement.querySelectorAll('.meter__bar--filled').length;

    it('is fetched when the field is first focused, and not before', fakeAsync(() => {
      render();
      type('ab');
      flushMicrotasks();
      expect(meter.load).not.toHaveBeenCalled();
      expect(getComputedStyle(find('.meter')!).visibility).toBe('hidden');

      focus();
      expect(meter.load).toHaveBeenCalledTimes(1);
      expect(word()).toBe('Fair');
      expect(getComputedStyle(find('.meter')!).visibility).toBe('visible');

      focus();
      expect(meter.load).toHaveBeenCalledTimes(1);
      tick(STRENGTH_ANNOUNCEMENT_INTERVAL_MS);
    }));

    it('gives the strength as a word, with as many bars', fakeAsync(() => {
      render();
      focus();
      expect(word()).toBe('');
      for (const [password, expected, bars] of [
        ['a', 'Weak', 1], ['ab', 'Fair', 2], ['abc', 'Good', 3], ['abcd', 'Strong', 4], ['', '', 0],
      ] as const) {
        type(password);
        expect(word()).toBe(expected);
        expect(filled()).toBe(bars);
      }
      tick(2 * STRENGTH_ANNOUNCEMENT_INTERVAL_MS);
    }));

    it('knows whose password it is', fakeAsync(() => {
      render(of(defaults), { email: 'kit@example.com', firstName: 'Kit', lastName: 'Rivers' });
      focus();
      type('ab');
      expect(scored.at(-1))
        .toEqual({ password: 'ab', about: ['kit@example.com', 'kit', 'Kit', 'Rivers'] });
      tick(STRENGTH_ANNOUNCEMENT_INTERVAL_MS);
    }));

    it('only advises', fakeAsync(() => {
      render(of({ ...defaults, min_length: 1 }));
      focus();
      type('a');
      expect(word()).toBe('Weak');
      expect(send().disabled).toBeFalse();
      tick(STRENGTH_ANNOUNCEMENT_INTERVAL_MS);
    }));

    it('stays away when it cannot be fetched, and asks again at the next focus', fakeAsync(() => {
      render();
      meter.load.and.rejectWith(new Error('offline'));
      type('copper lantern walks');
      focus();
      expect(word()).toBe('');
      expect(send().disabled).toBeFalse();

      meter.load.and.resolveTo(byLength);
      focus();
      expect(word()).toBe('Strong');
      tick(STRENGTH_ANNOUNCEMENT_INTERVAL_MS);
    }));

    it('reads out a change of strength politely, at most once a second', fakeAsync(() => {
      render();
      focus();
      expect(find('[data-test="password-strength-announcement"]')!.getAttribute('aria-live'))
        .toBe('polite');
      expect(find('.meter')!.getAttribute('aria-hidden')).toBe('true');
      expect(announced()).toBe('');

      type('a');
      expect(announced()).toBe('Password strength: Weak');
      type('ab');
      type('abc');
      tick(STRENGTH_ANNOUNCEMENT_INTERVAL_MS - 1);
      fixture.detectChanges();
      expect(announced()).toBe('Password strength: Weak');
      // Only what it is by then: Fair is never read.
      tick(1);
      fixture.detectChanges();
      expect(announced()).toBe('Password strength: Good');

      // The second has to pass after this one too.
      type('abcd');
      expect(announced()).toBe('Password strength: Good');
      tick(STRENGTH_ANNOUNCEMENT_INTERVAL_MS);
      fixture.detectChanges();
      expect(announced()).toBe('Password strength: Strong');

      type('abcde');
      tick(STRENGTH_ANNOUNCEMENT_INTERVAL_MS);
      fixture.detectChanges();
      expect(announced()).toBe('Password strength: Strong');
      // Nothing is waiting any more, so this one is read at once.
      type('a');
      expect(announced()).toBe('Password strength: Weak');
      fixture.destroy();
    }));
  });

  it('is marked required in a form group when its control is, and only then', () => {
    TestBed.configureTestingModule({
      imports: [TestNamedPageComponent, NoopAnimationsModule],
      providers: [{ provide: AuthService, useValue: { passwordRules: () => of(defaults) } }],
    });
    const named = TestBed.createComponent(TestNamedPageComponent);
    named.detectChanges();
    const marks = (id: string) => {
      const field = (named.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`#${id}`)!;
      return {
        required: field.required,
        aria: field.getAttribute('aria-required'),
        asterisk: !!field.closest('mat-form-field')!
          .querySelector('.mat-mdc-form-field-required-marker'),
      };
    };
    expect(marks('needed')).toEqual({ required: true, aria: 'true', asterisk: true });
    expect(marks('optional')).toEqual({ required: false, aria: 'false', asterisk: false });
  });
});
