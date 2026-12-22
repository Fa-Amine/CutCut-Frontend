import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, of, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AuthConfig { googleClientId: string; emailEnabled: boolean; }
export interface AccountSecurity { email: string; emailVerified: boolean; hasPassword: boolean; googleLinked: boolean; }

const NOTHING: AuthConfig = { googleClientId: '', emailEnabled: false };

/** Message affichable pour un envoi ou une vérification de code (à passer dans LanguageService.tr). */
export function emailCodeFailure(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return 'Le serveur ne répond pas. Réessaie dans un instant.';
  if (error.status === 0) return 'Connexion au serveur impossible. Vérifie ta connexion.';
  if (error.status === 401) return 'Ta session a expiré. Reconnecte-toi.';
  const message = error.error?.message;
  if ([400, 409, 429, 503].includes(error.status) && typeof message === 'string' && message) return message;
  return 'L’envoi ou la vérification n’a pas pu être confirmé. Patiente puis réessaie.';
}

/** Confirmation de l'email et fonctions de connexion réellement configurées sur le serveur. */
@Injectable({ providedIn: 'root' })
export class AccountSecurityService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiBaseUrl;
  private loading = false;

  /** Vide tant que le serveur n'a pas répondu : aucune fonction indisponible n'est proposée. */
  readonly config = signal<AuthConfig>(NOTHING);

  load(): void {
    if (this.loading || this.config() !== NOTHING) return;
    this.loading = true;
    this.http.get<AuthConfig>(this.api + '/public/auth-config').pipe(timeout(15000), catchError(() => of(null)))
      .subscribe(config => {
        this.loading = false;
        if (config) this.config.set({ googleClientId: config.googleClientId || '', emailEnabled: config.emailEnabled === true });
      });
  }

  status(): Observable<AccountSecurity> {
    return this.http.get<AccountSecurity>(this.api + '/account/security').pipe(timeout(15000));
  }
  sendCode(): Observable<void> {
    return this.http.post<void>(this.api + '/account/email/send', null).pipe(timeout(30000));
  }
  confirmCode(code: string): Observable<void> {
    return this.http.post<void>(this.api + '/account/email/confirm', { code }).pipe(timeout(20000));
  }
}
