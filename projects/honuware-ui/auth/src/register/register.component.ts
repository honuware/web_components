import { Component, Inject } from '@angular/core';

import { ReactiveFormsModule, FormBuilder, FormGroup, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../auth.service';
import { AUTH_ROUTES, AuthRoutes } from '../auth-routes';
import { NewPasswordFieldComponent } from '../new-password-field/new-password-field.component';
import { rememberReturnUrl } from '../remembered-return-url';
import { ActivatedRoute, Router } from '@angular/router';
import { sanitizeReturnUrl, ToastService } from '@honuware/ui/foundation';
import { ErrorService } from '@honuware/ui/access';
import { HttpErrorResponse } from '@angular/common/http';

@Component({
  selector: 'hw-register',
  standalone: true,
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatIcon, MatProgressSpinnerModule, NewPasswordFieldComponent],
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.scss']
})
export class RegisterComponent {
  form: FormGroup;
  hidePassword = true;
  /** The server's sentence for refusing the password. */
  passwordRefusal = '';
  /** True from **Register** until the server answers. */
  registering = false;
  /**
   * Beta feedback 4.5: where they were going (an invitation sends people to
   * Sharing). Kept past check-email and the activation link, for the first
   * sign-in. Sanitized here; '/' when there's none or it isn't allowed.
   */
  private readonly returnUrl: string;

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    private toastService: ToastService,
    private errorService: ErrorService,
    @Inject(AUTH_ROUTES) private authRoutes: AuthRoutes
  ) {
    const query = this.route.snapshot.queryParamMap;
    this.form = this.fb.group(
      {
        // An invitation link fills in the address it was sent to.
        email: [query.get('email') ?? '', [Validators.required, Validators.email]],
        first_name: ['', [Validators.required]],
        last_name: ['', [Validators.required]],
        password: ['', [Validators.required]],
        password2: ['', [Validators.required]],
      },
      { validators: this.passwordsMatchValidator }
    );
    this.returnUrl = sanitizeReturnUrl(query.get('returnUrl'), this.authRoutes.returnUrlAllowlist);
  }

  togglePasswordVisibility(): void {
    this.hidePassword = !this.hidePassword;
  }

  /** The password doesn't meet a rule that shows under it yet, so Register waits. */
  passwordFallsShort(): boolean {
    return !!this.form.get('password')?.hasError('passwordRules');
  }

  // Custom validator that flags mismatch only when both fields are dirty and values differ
  private passwordsMatchValidator(group: AbstractControl): ValidationErrors | null {
    const password = group.get('password');
    const password2 = group.get('password2');
    if (!password || !password2) return null;

    const bothDirty = password.dirty && password2.dirty;
    const mismatch = password.value !== password2.value;

    if (bothDirty && mismatch) {
      password2.setErrors({ mismatch: true });
      return { mismatch: true };
    } else {
      // Clear mismatch error when aligned or not both dirty
      if (password2.hasError('mismatch')) {
        const otherErrors = { ...password2.errors };
        delete otherErrors['mismatch'];
        password2.setErrors(Object.keys(otherErrors).length ? otherErrors : null);
      }
      return null;
    }
  }

  onRegister(): void {
    // Enter in a field submits the form even while the button is disabled.
    if (this.registering) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const email = this.form.get('email')?.value ?? '';
    const firstName = this.form.get('first_name')?.value ?? '';
    const lastName = this.form.get('last_name')?.value ?? '';
    const password = this.form.get('password')?.value ?? '';

    // Beta feedback 10.15: a slow password hash on the server; one click is
    // one account request.
    this.registering = true;
    this.passwordRefusal = '';
    this.authService.register(firstName, lastName, email, password).subscribe({
      // To the "check your email" page when the consumer routes one (the
      // address rides along as history state so the page can name it);
      // otherwise straight to login, as before checkEmailPath existed. Either
      // way the first sign-in goes where they were headed (or nowhere special:
      // '/' forgets an older one).
      next: () => {
        this.registering = false;
        rememberReturnUrl(this.returnUrl);
        return this.authRoutes.checkEmailPath
          ? this.router.navigate([this.authRoutes.checkEmailPath], { state: { email } })
          : this.router.navigate([this.authRoutes.loginPath]);
      },
      error: (err: HttpErrorResponse) => {
        this.registering = false;
        const problem = this.errorService.parseError(err);
        if (problem.status === 400 && problem.field === 'password') {
          this.passwordRefusal = this.errorService.getUserFriendlyMessage(problem);
          return;
        }
        this.toastService.error(this.errorService.getUserFriendlyMessage(problem));
      }
    });
  }

  showPasswordMismatch(): boolean {
    const password = this.form.get('password');
    const password2 = this.form.get('password2');
    if (!password || !password2) return false;
    return !!password.dirty && !!password2.dirty && password.value !== password2.value;
  }
}
