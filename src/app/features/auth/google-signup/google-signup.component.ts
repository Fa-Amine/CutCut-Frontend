import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { redirectAfterLogin } from '../../../core/navigation';
import { AuthService, authError } from '../../../core/services/auth.service';
import { GoogleIdentityService } from '../../../core/services/google-identity.service';
import { LanguageService } from '../../../core/services/language.service';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';
import { PRIVACY_URL } from '../../../shared/legal';
import { TrPipe } from '../../../shared/tr.pipe';
import { AuthShellComponent } from '../shared/auth-shell.component';

/** Premier passage avec Google : il ne manque que le téléphone, nécessaire aux rendez-vous. */
@Component({
  selector: 'app-google-signup',
  standalone: true,
  imports: [FormsModule, RouterLink, ButtonModule, InputTextModule, AuthShellComponent, ErrorAlertComponent, TrPipe],
  styleUrl: '../login/login.component.css',
  template: `
    <app-auth-shell>
      <form class="auth-form" (ngSubmit)="submit()">
        <div class="form-header">
          <h2>{{ 'Encore une étape' | tr }}</h2>
          <p>{{ 'Ajoute ton téléphone : le professionnel pourra te joindre pour tes rendez-vous.' | tr }}</p>
        </div>
        @if (error()) { <app-error-alert [showReload]="false" [title]="lang.t().error" [message]="error() | tr" /> }
        <div class="form-group">
          <label for="gs-email">{{ lang.t().email }}</label>
          <input id="gs-email" type="email" pInputText name="email" class="w-full locked" [value]="pending?.email ?? ''" readonly />
        </div>
        <div class="form-group">
          <label for="gs-name">{{ lang.t().fullName }}</label>
          <input id="gs-name" type="text" pInputText name="name" class="w-full" autocomplete="name" maxlength="120" [(ngModel)]="name" />
        </div>
        <div class="form-group">
          <label for="gs-phone">{{ lang.t().phoneNumber }}</label>
          <input id="gs-phone" type="tel" pInputText name="phone" class="w-full" autocomplete="tel" maxlength="30" [placeholder]="lang.t().phoneNumberPlaceholder" [(ngModel)]="phone" />
        </div>
        <p class="hint">{{ lang.isArabic() ? 'بإنشاء حسابك فإنك تطلع على' : 'En créant ton compte, tu prends connaissance de la' }} <a [href]="privacyUrl" target="_blank" rel="noopener">{{ 'Politique de confidentialité' | tr }}</a>.</p>
        <button pButton type="submit" class="submit-btn" [label]="busy() ? '...' : ('Créer mon compte' | tr)" [disabled]="busy()"></button>
        <div class="auth-footer"><a routerLink="/login">{{ 'Retour à la connexion' | tr }}</a></div>
      </form>
    </app-auth-shell>
  `,
})
export class GoogleSignupComponent {
  private readonly auth = inject(AuthService);
  private readonly google = inject(GoogleIdentityService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly lang = inject(LanguageService);

  readonly privacyUrl = PRIVACY_URL;
  readonly pending = this.google.pending;
  readonly busy = signal(false);
  readonly error = signal('');
  name = this.pending?.name ?? '';
  phone = '';

  constructor() {
    // Page rechargée : l'identité Google n'est jamais enregistrée, il faut recommencer.
    if (!this.pending) void this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  submit(): void {
    if (this.busy() || !this.pending) return;
    if (!this.name.trim()) { this.error.set('Veuillez entrer votre nom complet.'); return; }
    if (this.phone.replace(/\D/g, '').length < 9) { this.error.set('Veuillez entrer votre numéro de téléphone.'); return; }
    this.busy.set(true);
    this.error.set('');
    this.auth.registerWithGoogle(this.pending.credential, this.name.trim(), this.phone.trim()).subscribe({
      next: account => {
        this.google.pending = null;
        void this.router.navigateByUrl(redirectAfterLogin(account.role, this.route.snapshot.queryParamMap.get('redirect')), { replaceUrl: true });
      },
      error: error => { this.busy.set(false); this.error.set(authError(error)); },
    });
  }
}
