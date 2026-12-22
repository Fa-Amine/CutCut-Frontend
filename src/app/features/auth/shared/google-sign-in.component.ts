import { Component, EventEmitter, Input, Output, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { redirectAfterLogin } from '../../../core/navigation';
import { AuthResponse } from '../../../core/models/auth.models';
import { AuthService, authError } from '../../../core/services/auth.service';
import { GoogleIdentityService } from '../../../core/services/google-identity.service';
import { GoogleButtonComponent } from '../../../shared/google-button.component';
import { TrPipe } from '../../../shared/tr.pipe';

/** Connexion avec Google sur les pages Connexion et Inscription, avec son séparateur. */
@Component({
  selector: 'app-google-sign-in',
  standalone: true,
  host: { '[class.idle]': '!removed() && !button()?.ready()' },
  imports: [ButtonModule, GoogleButtonComponent, TrPipe],
  template: `
    @if (removed(); as account) {
      <div class="notice" role="status">
        <p>{{ 'Par sécurité, l’ancien mot de passe de ce compte a été désactivé. Tu peux en choisir un nouveau avec « Mot de passe oublié ? ».' | tr }}</p>
        <button pButton type="button" [label]="'Continuer' | tr" (click)="enter(account)"></button>
      </div>
    } @else {
      @if (!first && google.ready()) { <p class="or"><span>{{ 'ou' | tr }}</span></p> }
      <app-google-button #google [class.busy]="busy()" (credential)="signIn($event)" />
      @if (first && google.ready()) { <p class="or"><span>{{ 'ou' | tr }}</span></p> }
    }
  `,
  styles: [`
    :host { display: block; }
    /* Pas de bouton (non configuré ou bloqué) : annule l'espacement du formulaire. */
    :host(.idle) { margin-top: -1.2rem; }
    .or { display: flex; align-items: center; gap: 0.9rem; margin: 0 0 1.2rem; color: #64748b; font-size: 0.88rem; }
    app-google-button + .or { margin: 1.2rem 0 0; }
    .or::before, .or::after { content: ''; flex: 1; height: 1px; background: #e2e8f0; }
    .busy { opacity: .55; pointer-events: none; }
    .notice { display: grid; gap: 0.85rem; padding: 0.85rem 1rem; border-radius: 12px; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; font-size: 0.9rem; }
    .notice p { margin: 0; line-height: 1.55; }
  `],
})
export class GoogleSignInComponent {
  private readonly auth = inject(AuthService);
  private readonly identity = inject(GoogleIdentityService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly button = viewChild(GoogleButtonComponent);
  /** Placé avant le formulaire : le séparateur passe en dessous. */
  @Input() first = false;
  /** Message d'erreur, affiché par la page avec son alerte habituelle ; vide au début d'un essai. */
  @Output() readonly failed = new EventEmitter<string>();
  readonly busy = signal(false);
  readonly removed = signal<AuthResponse | null>(null);

  signIn(credential: string): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.emit('');
    this.auth.google(credential).subscribe({
      next: answer => {
        this.busy.set(false);
        if ('needsRegistration' in answer) {
          this.identity.pending = { credential, name: answer.name ?? '', email: answer.email };
          void this.router.navigate(['/google-signup'], { queryParamsHandling: 'preserve' });
        } else if (answer.passwordRemoved) {
          this.removed.set(answer);
        } else {
          this.enter(answer);
        }
      },
      error: error => { this.busy.set(false); this.failed.emit(authError(error)); },
    });
  }

  enter(account: AuthResponse): void {
    void this.router.navigateByUrl(redirectAfterLogin(account.role, this.route.snapshot.queryParamMap.get('redirect')), { replaceUrl: true });
  }
}
