import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { LanguageService } from '../core/services/language.service';
import { PRIVACY_URL } from './legal';
import { TrPipe } from './tr.pipe';

/** Confidentialité et suppression définitive du compte, communes à tous les espaces. */
@Component({
  selector: 'app-account-legal',
  standalone: true,
  imports: [FormsModule, TrPipe],
  template: `
    <section class="legal">
      <h2>{{ 'Confidentialité et compte' | tr }}</h2>
      <a [href]="privacyUrl" target="_blank" rel="noopener">{{ 'Politique de confidentialité' | tr }}</a>

      @if (!open()) {
        <button type="button" class="link danger" (click)="show()">{{ 'Supprimer mon compte' | tr }}</button>
      } @else {
        <form class="confirm" (ngSubmit)="remove()" aria-labelledby="delete-title">
          <h3 id="delete-title">{{ 'Supprimer définitivement ton compte ?' | tr }}</h3>
          <p>{{ 'Ton profil, tes photos, tes messages, tes adresses et tes documents seront effacés. Tes rendez-vous à venir seront annulés et ton solde sera perdu. Cette action est irréversible.' | tr }}</p>
          <p>{{ 'L’historique financier est conservé sans ton nom, pour la comptabilité.' | tr }}</p>
          <label for="delete-password">{{ 'Confirme avec ton mot de passe' | tr }}</label>
          <input id="delete-password" type="password" name="password" autocomplete="current-password"
            [(ngModel)]="password" [disabled]="busy()" required />
          @if (error()) { <p class="error" role="alert">{{ error() | tr }}</p> }
          <div class="actions">
            <button type="button" (click)="open.set(false)" [disabled]="busy()">{{ 'Garder mon compte' | tr }}</button>
            <button type="submit" class="danger" [disabled]="busy() || !password">
              {{ (busy() ? 'Suppression…' : 'Supprimer définitivement') | tr }}
            </button>
          </div>
        </form>
      }
    </section>
  `,
  styles: [`
    :host button { cursor: pointer; border: 0; font: inherit; }
    .legal { border: 1px solid #e4e6e3; background: #fff; color: #101d18; border-radius: 18px; padding: 18px; margin: 14px 0; display: grid; gap: 12px; }
    h2 { font-size: 15px; font-weight: 700; margin: 0; }
    h3 { font-size: 16px; font-weight: 700; margin: 0; }
    p, label { font-size: 13px; line-height: 1.55; margin: 0; color: #46514c; }
    a, .link { min-height: 44px; display: flex; align-items: center; font-size: 14px; color: #101d18; text-decoration: underline; background: none; padding: 0; text-align: start; }
    .confirm { display: grid; gap: 10px; border-top: 1px solid #e4e6e3; padding-top: 14px; }
    input { min-height: 48px; border: 1px solid #b9c0bb; border-radius: 12px; padding: 0 14px; font: inherit; background: #fff; color: #101d18; }
    .actions { display: flex; flex-wrap: wrap; gap: 10px; }
    .actions button { flex: 1 1 140px; min-height: 48px; border-radius: 12px; font-weight: 600; font-size: 14px; background: #eceeeb; color: #101d18; }
    .actions .danger { background: #b3261e; color: #fff; }
    .actions button:disabled { opacity: .55; }
    .link.danger, .error { color: #b3261e; }
  `],
})
export class AccountLegalComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly lang = inject(LanguageService);

  readonly privacyUrl = PRIVACY_URL;
  readonly open = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  password = '';

  show(): void {
    this.password = '';
    this.error.set('');
    this.open.set(true);
  }

  remove(): void {
    if (this.busy() || !this.password) return;
    this.busy.set(true);
    this.error.set('');
    this.auth.deleteAccount(this.password).subscribe({
      next: () => {
        this.password = '';
        this.open.set(false);
        this.busy.set(false);
        void this.router.navigate(['/login'], { queryParams: { notice: 'deleted' }, replaceUrl: true });
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.password = '';
        this.error.set(this.describe(error));
      },
    });
  }

  private describe(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const message = error.error?.message;
      // Mot de passe incorrect (403) ou opération à terminer d'abord (409) : le serveur explique quoi faire.
      if ((error.status === 403 || error.status === 409) && typeof message === 'string') return this.lang.tr(message);
      if (error.status === 0) return this.lang.tr('Connexion impossible. Vérifie ta connexion puis réessaie.');
    }
    return this.lang.tr('La suppression n’a pas pu être confirmée. Reconnecte-toi pour vérifier, puis réessaie.');
  }
}
