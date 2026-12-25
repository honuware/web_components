import {
  AfterContentInit,
  Component,
  DestroyRef,
  Injector,
  OnChanges,
  OnInit,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  ControlValueAccessor,
  FormControl,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NgControl,
  ReactiveFormsModule,
  ValidationErrors,
  Validator,
  Validators,
} from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { PasswordRules } from '@honuware/ui/access';

import { AuthService } from '../auth.service';
import { PasswordOwner, checkPasswordRules } from './password-rules';
import {
  PasswordScorer,
  PasswordStrength,
  PasswordStrengthMeter,
} from './password-strength-meter';

/** At most one change of strength is read out in this time. */
export const STRENGTH_ANNOUNCEMENT_INTERVAL_MS = 1000;

const STRENGTHS: readonly PasswordStrength[] = ['Weak', 'Fair', 'Good', 'Strong'];

let nextId = 0;

/**
 * Where somebody chooses a new password: the field with its show button, the
 * server's rules with a tick for each one met, and a meter of how strong it is.
 *
 * It's a form control. While a rule the browser can check isn't met, the control
 * has the error `passwordRules`. The server has the last word: what it says when
 * it refuses goes in `serverRefusal`, and shows until something else is typed.
 * If the rules can't be read there are none here, and the server decides alone.
 *
 * The meter only advises. Its word lists are fetched when the field is first
 * focused, and without them there's no meter.
 */
@Component({
  selector: 'hw-new-password-field',
  standalone: true,
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatIcon],
  templateUrl: './new-password-field.component.html',
  styleUrls: ['./new-password-field.component.scss'],
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => NewPasswordFieldComponent), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => NewPasswordFieldComponent), multi: true },
  ],
})
export class NewPasswordFieldComponent
  implements ControlValueAccessor, Validator, OnInit, OnChanges, AfterContentInit {
  readonly label = input('New Password');
  /**
   * Whose password it is, for the rule about names and for the meter. Not plain
   * `email`: Angular's EmailValidator takes that on a form control, and would
   * refuse every password that isn't an address.
   */
  readonly emailAddress = input('');
  readonly firstName = input('');
  readonly lastName = input('');
  /**
   * The server's sentence for refusing what was sent. Typing empties it, so bind
   * it both ways: the same refusal twice in a row then shows twice.
   */
  readonly serverRefusal = model('');
  /** Whether what's typed can be read, for a page that shows a second field with it. */
  readonly shown = model(false);
  /** The input's own id. */
  readonly inputId = input(`hw-new-password-${nextId++}`);

  private readonly authService = inject(AuthService);
  private readonly meter = inject(PasswordStrengthMeter);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly control = new FormControl('', { nonNullable: true });
  protected readonly strengths = STRENGTHS;
  private readonly password = signal('');
  private readonly rules = signal<PasswordRules | null>(null);
  private readonly scorer = signal<PasswordScorer | null>(null);
  private readonly owner = computed<PasswordOwner>(() => ({
    email: this.emailAddress() ?? '',
    firstName: this.firstName() ?? '',
    lastName: this.lastName() ?? '',
  }));

  protected readonly ruleLines = computed(() => {
    const rules = this.rules();
    return rules ? checkPasswordRules(rules, this.password(), this.owner()) : [];
  });
  protected readonly strength = computed<PasswordStrength | null>(() => {
    const scorer = this.scorer();
    const password = this.password();
    if (!scorer || !password) return null;
    const { email, firstName, lastName } = this.owner();
    return scorer(password, [email, email.split('@')[0], firstName, lastName]);
  });
  /** How many of the meter's four bars are filled. */
  protected readonly level = computed(() => {
    const strength = this.strength();
    return strength ? STRENGTHS.indexOf(strength) + 1 : 0;
  });
  /** What a screen reader is told, in a region of its own. */
  protected readonly announcement = signal('');
  private announcementTimer: ReturnType<typeof setTimeout> | null = null;

  /** The control on the outside, whose errors make this one red. */
  private outer: NgControl | null = null;
  protected readonly errorStateMatcher: ErrorStateMatcher = {
    isErrorState: () =>
      !!this.serverRefusal() || (!!this.outer?.touched && !!this.outer.invalid),
  };

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private onValidatorChange: () => void = () => undefined;

  constructor() {
    this.control.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      this.password.set(value);
      this.serverRefusal.set('');
      this.onChange(value);
    });
    effect(() => {
      // Read here, as announcing may return before it does.
      this.strength();
      this.announceStrength();
    });
    this.destroyRef.onDestroy(() => {
      if (this.announcementTimer !== null) clearTimeout(this.announcementTimer);
    });
  }

  ngOnInit(): void {
    // Not injected at the start: it asks for this component as its accessor.
    this.outer = this.injector.get(NgControl, null, { self: true, optional: true });
    this.authService.passwordRules().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (rules) => {
        this.rules.set(rules ?? null);
        this.onValidatorChange();
      },
      error: () => undefined,
    });
  }

  ngAfterContentInit(): void {
    // Not in ngOnInit: formControlName finds its control only after that.
    if (this.outer?.control?.hasValidator(Validators.required)) {
      // The label's asterisk, and aria-required.
      this.control.addValidators(Validators.required);
    }
  }

  ngOnChanges(): void {
    // A name typed elsewhere can break a rule here.
    this.onValidatorChange();
  }

  writeValue(value: string | null): void {
    this.password.set(value ?? '');
    this.control.setValue(value ?? '', { emitEvent: false });
  }

  registerOnChange(onChange: (value: string) => void): void {
    this.onChange = onChange;
  }

  registerOnTouched(onTouched: () => void): void {
    this.onTouched = onTouched;
  }

  setDisabledState(disabled: boolean): void {
    if (disabled) {
      this.control.disable({ emitEvent: false });
    } else {
      this.control.enable({ emitEvent: false });
    }
  }

  registerOnValidatorChange(onValidatorChange: () => void): void {
    this.onValidatorChange = onValidatorChange;
  }

  validate(control: AbstractControl): ValidationErrors | null {
    const rules = this.rules();
    if (!rules) return null;
    const lines = checkPasswordRules(rules, control.value ?? '', this.owner());
    return lines.every((line) => line.met) ? null : { passwordRules: true };
  }

  protected touched(): void {
    this.onTouched();
  }

  protected toggleShown(): void {
    this.shown.update((shown) => !shown);
  }

  protected loadMeter(): void {
    if (this.scorer()) return;
    this.meter.load().then(
      (scorer) => this.scorer.set(scorer),
      // No meter then. It's advice, and the next focus asks again.
      () => undefined,
    );
  }

  /** Says the strength, and what it has become a while later if that's different. */
  private announceStrength(): void {
    if (this.announcementTimer !== null) return;
    const strength = this.strength();
    const text = strength ? `Password strength: ${strength}` : '';
    if (text === untracked(this.announcement)) return;
    this.announcement.set(text);
    this.announcementTimer = setTimeout(() => {
      this.announcementTimer = null;
      this.announceStrength();
    }, STRENGTH_ANNOUNCEMENT_INTERVAL_MS);
  }
}
