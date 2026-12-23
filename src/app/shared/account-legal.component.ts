import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { AccountSecurity, AccountSecurityService } from '../core/services/account-security.service';
import { AuthService } from '../core/services/auth.service';
import { LanguageService } from '../core/services/language.service';
import { DeleteReasonsComponent, DeletionFeedback } from './delete-reasons.component';
import { AccountSpace } from './deletion-reasons';
import { PRIVACY_URL } from './legal';
import { GoogleButtonComponent } from './google-button.component';
import { TrPipe } from './tr.pipe';

/** Email, confidentialité et suppression définitive du compte, communes à tous les espaces. */
@Component({
  selector: 'app-account-legal',
  standalone: true,
  imports: [FormsModule, RouterLink, GoogleButtonComponent, DeleteReasonsComponent, TrPipe],
  template: `
    <section class="legal">
      <h2>{{ 'Confidentialité et compte' | tr }}</h2>
      @if (security(); as account) {
        @if (account.emailVerified) {
          <p class="email"><span>{{ account.email }}</span><strong class="ok">{{ 'E-mail confirmé' | tr }}</strong></p>
        } @else if (emailEnabled()) {
          <p class="email"><span>{{ account.email }}</span><strong>{{ 'E-mail non confirmé' | tr }}</strong></p>
          <a class="confirm-email" routerLink="/confirm-email" [queryParams]="{ next: here }">{{ 'Confirmer mon e-mail' | tr }}</a>
        }
      }
      <a [href]="privacyUrl" target="_blank" rel="noopener">{{ 'Politique de confidentialité' | tr }}</a>

      @if (asking()) {
        <app-delete-reasons [space]="space" (keep)="asking.set(false)" (proceed)="confirmDeletion($event)" (edit)="edit.emit()" (section)="section.emit($event)" />
      } @else if (!open()) {
        <button type="button" class="link danger" (click)="asking.set(true)">{{ 'Supprimer mon compte' | tr }}</button>
      } @else {
        <form class="confirm" (ngSubmit)="remove()" aria-labelledby="delete-title">
          <h3 id="delete-title">{{ 'Supprimer définitivement ton compte ?' | tr }}</h3>
          <p>{{ 'Ton profil, tes photos, tes messages, tes adresses et tes documents seront effacés. Tes rendez-vous à venir seront annulés et ton solde sera perdu. Cette action est irréversible.' | tr }}</p>
          @if (space === 'client') { <p>{{ 'Tes cartes de fidélité et tes cadeaux seront aussi perdus.' | tr }}</p> }
          <p>{{ 'L’historique financier est conservé sans ton nom, pour la comptabilité.' | tr }}</p>
          @if (hasPassword()) {
            <label for="delete-password">{{ 'Confirme avec ton mot de passe' | tr }}</label>
            <input id="delete-password" type="password" name="password" autocomplete="current-password"
              [(ngModel)]="password" [disabled]="busy()" required />
          } @else {
            <p>{{ (googleCredential() ? 'Compte Google confirmé. Tu peux terminer la suppression.' : 'Ton compte n’a pas de mot de passe. Confirme avec Google, ou choisis un mot de passe.') | tr }}</p>
            @if (!googleCredential()) {
              <app-google-button (credential)="googleCredential.set($event)" />
              <a routerLink="/forgot-password">{{ 'Choisir un mot de passe' | tr }}</a>
            }
          }
          @if (error()) { <p class="error" role="alert">{{ error() | tr }}</p> }
          <div class="actions">
            <button type="button" (click)="open.set(false)" [disabled]="busy()">{{ 'Garder mon compte' | tr }}</button>
            <button type="submit" class="danger" [disabled]="busy() || !canRemove()">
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
    .actions button { flex: 1 1 140px; min-height: 48px; border-radius: 999px; font-weight: 600; font-size: 14px; background: #eceeeb; color: #101d18; }
    .actions .danger { background: #b3261e; color: #fff; }
    .actions button:disabled { opacity: .55; }
    .email { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; font-size: 14px; }
    .email span { overflow-wrap: anywhere; min-width: 0; }
    .email strong { font-weight: 700; color: #8a5a00; }
    .email .ok { color: #1c6b3f; }
    a.confirm-email { justify-self: start; justify-content: center; padding: 0 24px; border-radius: 999px; background: #171717; color: #fff; font-weight: 600; text-decoration: none; }
    @media (max-width: 640px) { a.confirm-email { justify-self: stretch; } }
    .link.danger, .error { color: #b3261e; }
  `],
})
export class AccountLegalComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly lang = inject(LanguageService);

  readonly privacyUrl = PRIVACY_URL;
  @Input() space: AccountSpace = 'client';
  /** Solutions rapides qui dépendent de la page : modifier le profil, ouvrir une section du centre. */
  @Output() readonly edit = new EventEmitter<void>();
  @Output() readonly section = new EventEmitter<'planning' | 'loyalty' | 'bookings' | 'centre'>();
  /** Étape « pourquoi partir », avant la confirmation. */
  readonly asking = signal(false);
  private feedback: DeletionFeedback = {};
  readonly open = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  password = '';

  private readonly accountSecurity = inject(AccountSecurityService);
  readonly here = this.router.url.split(/[?#]/)[0];
  readonly security = signal<AccountSecurity | null>(null);
  readonly emailEnabled = computed(() => this.accountSecurity.config().emailEnabled);
  /** Sans réponse du serveur, le mot de passe reste demandé. */
  readonly hasPassword = computed(() => this.security()?.hasPassword !== false);
  readonly googleCredential = signal('');

  constructor() {
    this.accountSecurity.load();
    this.accountSecurity.status().subscribe({ next: value => this.security.set(value), error: () => undefined });
  }

  canRemove(): boolean { return this.hasPassword() ? !!this.password : !!this.googleCredential(); }

  confirmDeletion(feedback: DeletionFeedback): void {
    this.feedback = feedback;
    this.asking.set(false);
    this.show();
  }

  private show(): void {
    this.googleCredential.set('');
    this.password = '';
    this.error.set('');
    this.open.set(true);
  }

  remove(): void {
    if (this.busy() || !this.canRemove()) return;
    this.busy.set(true);
    this.error.set('');
    this.auth.deleteAccount({ ...(this.hasPassword() ? { password: this.password } : { googleCredential: this.googleCredential() }), ...this.feedback }).subscribe({
      next: () => {
        this.password = '';
        this.open.set(false);
        this.busy.set(false);
        void this.router.navigate(['/login'], { queryParams: { notice: 'deleted' }, replaceUrl: true });
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.password = '';
        this.googleCredential.set('');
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
