import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';
import { TrPipe } from '../../../shared/tr.pipe';
import { PASSWORD_RULE, validPassword } from '../password-rule';
import { AuthShellComponent } from '../shared/auth-shell.component';
import { resendTimer } from '../shared/resend-timer';

export function resetFailure(error: unknown, confirming: boolean): string {
  if (!(error instanceof HttpErrorResponse)) return 'Le serveur ne répond pas. Réessaie dans un instant.';
  if (error.status === 0) return 'Connexion au serveur impossible. Vérifie ta connexion.';
  if (error.status === 404 || error.status === 405) return 'La récupération du mot de passe est indisponible. Contacte CutCut.';
  if (error.status === 429) return 'Trop de demandes. Patiente avant de réessayer.';
  if (error.status === 400) return confirming ? 'Code invalide, expiré ou nombre de tentatives dépassé. Vérifie aussi ton nouveau mot de passe.' : 'Vérifie ton adresse e-mail.';
  return 'L’envoi ou la vérification n’a pas pu être confirmé. Patiente puis réessaie.';
}

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [FormsModule, RouterLink, InputTextModule, PasswordModule, ButtonModule, AuthShellComponent, ErrorAlertComponent, TrPipe],
  templateUrl: './forgot-password.component.html',
  styleUrl: '../login/login.component.css',
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);
  readonly lang = inject(LanguageService);
  readonly timer = resendTimer();
  readonly passwordRule = PASSWORD_RULE;

  readonly step = signal<'email' | 'code' | 'done'>('email');
  readonly busy = signal(false);
  readonly error = signal('');
  email = '';
  code = '';
  newPassword = '';
  confirmPassword = '';

  requestCode(): void {
    if (this.busy() || this.timer.seconds() > 0) return;
    this.email = this.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email)) { this.error.set('Vérifie ton adresse e-mail.'); return; }
    this.busy.set(true);
    this.error.set('');
    // Aussi après une coupure : l'envoi a peut-être eu lieu, ne pas en déclencher un second.
    this.timer.start();
    this.auth.forgotPassword(this.email).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.code = ''; this.step.set('code'); },
      error: error => this.error.set(resetFailure(error, false)),
    });
  }

  resetPassword(): void {
    if (this.busy()) return;
    if (!/^\d{6}$/.test(this.code.trim())) { this.error.set('Le code doit contenir 6 chiffres.'); return; }
    if (!validPassword(this.newPassword)) { this.error.set(PASSWORD_RULE); return; }
    if (this.newPassword !== this.confirmPassword) { this.error.set('Les deux mots de passe doivent être identiques.'); return; }
    this.busy.set(true);
    this.error.set('');
    this.auth.resetPassword(this.email, this.code, this.newPassword).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => { this.clearSecrets(); this.step.set('done'); },
      error: error => this.error.set(resetFailure(error, true)),
    });
  }

  changeEmail(): void {
    this.clearSecrets();
    this.error.set('');
    this.step.set('email');
  }

  private clearSecrets(): void { this.code = this.newPassword = this.confirmPassword = ''; }
}
