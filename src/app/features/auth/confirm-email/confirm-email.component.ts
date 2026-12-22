import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { finalize } from 'rxjs';
import { AccountSecurityService, emailCodeFailure } from '../../../core/services/account-security.service';
import { LanguageService } from '../../../core/services/language.service';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';
import { TrPipe } from '../../../shared/tr.pipe';
import { AuthShellComponent } from '../shared/auth-shell.component';
import { resendTimer } from '../shared/resend-timer';

/** Page interne de retour : jamais une adresse externe. */
export function safeNext(next: string | null): string {
  return next && /^\/(?!\/)[\w/-]*$/.test(next) ? next : '/';
}

@Component({
  selector: 'app-confirm-email',
  standalone: true,
  imports: [FormsModule, ButtonModule, InputTextModule, AuthShellComponent, ErrorAlertComponent, TrPipe],
  styleUrl: '../login/login.component.css',
  template: `
    <app-auth-shell>
      @if (done()) {
        <div class="auth-form">
          <span class="done-icon" aria-hidden="true">✓</span>
          <div class="form-header" role="status">
            <h2>{{ 'E-mail confirmé' | tr }}</h2>
            <p>{{ 'Ton compte est protégé : tu pourras le récupérer si tu oublies ton mot de passe.' | tr }}</p>
          </div>
          <button pButton type="button" class="submit-btn" [label]="'Continuer' | tr" (click)="leave()"></button>
        </div>
      } @else {
        <form class="auth-form" (ngSubmit)="sent() ? confirm() : send()">
          <div class="form-header">
            <h2>{{ 'Confirme ton e-mail' | tr }}</h2>
            @if (sent()) { <p>{{ 'Saisis le code à 6 chiffres envoyé à {email}. Vérifie aussi les courriers indésirables.' | tr:{ email: email() } }}</p> }
            @else { <p>{{ 'Nous t’enverrons un code à 6 chiffres pour vérifier que cette adresse est bien la tienne.' | tr }}</p> }
          </div>
          @if (error()) { <app-error-alert [showReload]="false" [title]="lang.t().error" [message]="error() | tr" /> }
          @if (sent()) {
            <div class="form-group">
              <label for="ce-code">{{ 'Code à 6 chiffres' | tr }}</label>
              <input id="ce-code" type="text" pInputText name="code" class="w-full code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr" [(ngModel)]="code" />
              <small class="hint">{{ 'Le code est valable 10 minutes.' | tr }}</small>
            </div>
            <button pButton type="submit" class="submit-btn" [label]="busy() ? '...' : ('Confirmer' | tr)" [disabled]="busy() || !codeValid"></button>
          } @else {
            <button pButton type="submit" class="submit-btn" [label]="busy() ? '...' : ('Recevoir le code' | tr)" [disabled]="busy()"></button>
          }
          <div class="auth-footer spread">
            @if (sent()) {
              <button type="button" class="link" (click)="send()" [disabled]="busy() || timer.seconds() > 0">{{ (timer.seconds() > 0 ? 'Renvoyer dans {n} s' : 'Renvoyer le code') | tr:{ n: timer.seconds() } }}</button>
            }
            <button type="button" class="link" (click)="leave()">{{ 'Plus tard' | tr }}</button>
          </div>
        </form>
      }
    </app-auth-shell>
  `,
})
export class ConfirmEmailComponent {
  private readonly api = inject(AccountSecurityService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly lang = inject(LanguageService);
  readonly timer = resendTimer();

  readonly email = signal('');
  readonly sent = signal(false);
  readonly done = signal(false);
  readonly busy = signal(true);
  readonly error = signal('');
  code = '';

  constructor() {
    this.api.status().pipe(finalize(() => this.busy.set(false))).subscribe({
      next: account => { this.email.set(account.email); this.done.set(account.emailVerified); },
      error: error => this.error.set(emailCodeFailure(error)),
    });
  }

  get codeValid(): boolean { return /^\d{6}$/.test(this.code.trim()); }

  send(): void {
    if (this.busy() || this.timer.seconds() > 0) return;
    this.busy.set(true);
    this.error.set('');
    this.api.sendCode().pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.sent.set(true); this.code = ''; this.timer.start(); },
      error: error => {
        if (error?.status === 409) { this.done.set(true); return; }
        this.error.set(emailCodeFailure(error));
        // 429 : un code valable existe peut-être déjà, la saisie reste possible.
        if (error?.status === 429) { this.sent.set(true); this.timer.start(); }
      },
    });
  }

  confirm(): void {
    if (this.busy() || !this.codeValid) return;
    this.busy.set(true);
    this.error.set('');
    this.api.confirmCode(this.code.trim()).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => this.done.set(true),
      error: error => { this.error.set(emailCodeFailure(error)); this.code = ''; },
    });
  }

  leave(): void {
    void this.router.navigateByUrl(safeNext(this.route.snapshot.queryParamMap.get('next')), { replaceUrl: true });
  }
}
