import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { TeamService } from './team.service';

/*
 * Accès à l'espace professionnel.
 * Le type (directeur, employé, indépendant) vient uniquement du serveur
 * (GET /account/professional-classification avec le jeton porteur homeServiceToken).
 * Une session équipe n'est valide qu'après un GET /team/me réussi.
 * Aucune erreur, réponse inconnue ou session absente ne mène à INDEPENDENT.
 * Le résultat reste en mémoire : jamais de stockage, ce n'est pas une autorité de sécurité.
 */
export type ProfessionalAccessState =
  'LOADING' | 'DIRECTOR' | 'EMPLOYEE' | 'INDEPENDENT' | 'AUTH_REQUIRED' | 'TEAM_AUTH_REQUIRED' | 'ERROR';
export type ProfessionalAccessResult = Exclude<ProfessionalAccessState, 'LOADING'>;

export const PROFESSIONAL_ENTRY = '/espace-pro';
const DESTINATIONS: Partial<Record<ProfessionalAccessResult, string>> = {
  DIRECTOR: '/establishment/dashboard',
  EMPLOYEE: '/employee/dashboard',
  INDEPENDENT: '/barber/dashboard',
};

export function professionalDestination(state: ProfessionalAccessState): string | null {
  return DESTINATIONS[state as ProfessionalAccessResult] ?? null;
}

const ALLOWED_PATH = /^\/(?:barber\/[a-z-]+|barber-bookings|establishment\/(?:dashboard|setup)|employee\/dashboard|team)$/;
const ALLOWED_QUERY = /^[A-Za-z0-9=&_-]*$/;

/** Retourne la route interne professionnelle demandée, ou null si elle n'est pas autorisée. */
export function safeProfessionalRedirect(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > 200) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (/[\\:#\s]|%(?:2f|5c|3a|00)/i.test(value) || /[\u0000-\u001f\u007f]/.test(value)) return null;
  const index = value.indexOf('?');
  const path = index < 0 ? value : value.slice(0, index);
  const query = index < 0 ? '' : value.slice(index + 1);
  return ALLOWED_PATH.test(path) && ALLOWED_QUERY.test(query) ? value : null;
}

/** Compte stocké localement (sert seulement à choisir s'il faut classer, jamais d'autorité). */
export function storedAccount(): { id: number | null; role: string } {
  try {
    const user = JSON.parse(localStorage.getItem('auth_user') || 'null');
    const id = Number(user?.id);
    return { id: Number.isSafeInteger(id) && id > 0 ? id : null, role: String(user?.role || '').toUpperCase() };
  } catch {
    return { id: null, role: '' };
  }
}

@Injectable({ providedIn: 'root' })
export class ProfessionalAccessService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly team = inject(TeamService);
  private readonly url = String(environment.apiBaseUrl).trim().replace(/\/+$/, '') + '/account/professional-classification';
  private readonly stateSignal = signal<ProfessionalAccessState>('LOADING');
  readonly state = this.stateSignal.asReadonly();
  private cached: { key: string; result: ProfessionalAccessResult } | null = null;
  private pending: { identity: string; promise: Promise<ProfessionalAccessResult> } | null = null;
  private epoch = 0;

  /** Compte + jeton porteur courants (en mémoire uniquement). */
  private identity(): string { return (storedAccount().id ?? '') + ':' + (this.auth.getHomeServiceToken() ?? ''); }
  /** Identité + révision équipe : change à la déconnexion, au changement de compte ou d'appartenance. */
  private key(): string { return this.identity() + ':' + this.team.revision(); }

  invalidate(): void {
    this.epoch++;
    this.cached = null;
    this.pending = null;
  }

  /** Une seule requête en vol par identité ; résultat mis en cache en mémoire jusqu'à invalidation. */
  resolve(): Promise<ProfessionalAccessResult> {
    const account = storedAccount();
    if (account.role !== 'BARBER' || account.id === null || !this.auth.getHomeServiceToken()) {
      return Promise.resolve(this.finish('AUTH_REQUIRED'));
    }
    if (this.cached?.key === this.key()) return Promise.resolve(this.finish(this.cached.result));
    const identity = this.identity();
    if (this.pending?.identity === identity) return this.pending.promise;
    this.stateSignal.set('LOADING');
    const promise: Promise<ProfessionalAccessResult> = this.run(identity, true).then(result => {
      if (this.pending?.promise === promise) this.pending = null;
      return result;
    });
    this.pending = { identity, promise };
    return promise;
  }

  private async run(identity: string, mayRestart: boolean): Promise<ProfessionalAccessResult> {
    const epoch = this.epoch;
    // Révision équipe attendue : mise à jour quand la résolution elle-même modifie la session équipe.
    const run = { revision: this.team.revision() };
    const result = await this.classify(false, run);
    // Le compte ou le jeton a changé pendant la résolution : ce résultat ne vaut pas pour le compte courant.
    if (this.identity() !== identity) {
      this.pending = null;
      return this.resolve();
    }
    // L'appartenance a changé pendant une résolution réussie : la refaire une seule fois.
    if (mayRestart && professionalDestination(result) && this.team.revision() !== run.revision) return this.run(identity, false);
    if (epoch === this.epoch) this.cached = { key: this.key(), result };
    return this.finish(result);
  }

  private finish(result: ProfessionalAccessResult): ProfessionalAccessResult {
    this.stateSignal.set(result);
    return result;
  }

  /** Vrai si le compte ou le jeton a changé depuis le début de la requête : aucun effet de bord alors. */
  private changed(accountId: number, token: string): boolean {
    return storedAccount().id !== accountId || this.auth.getHomeServiceToken() !== token;
  }

  private async classify(retried: boolean, run: { revision: number }): Promise<ProfessionalAccessResult> {
    const token = this.auth.getHomeServiceToken();
    const accountId = storedAccount().id;
    if (!token || accountId === null) return 'AUTH_REQUIRED';
    let body: { accountId?: unknown; professionalType?: unknown } | null;
    try {
      body = await firstValueFrom(this.http.get<{ accountId?: unknown; professionalType?: unknown }>(this.url, {
        headers: new HttpHeaders({ Authorization: 'Bearer ' + token }),
      }).pipe(timeout(15000)));
    } catch (error) {
      // Réponse pour un compte qui n'est plus le compte courant : ignorée, run() relance pour le nouveau.
      if (this.changed(accountId, token)) return 'ERROR';
      if (error instanceof HttpErrorResponse && error.status === 401) {
        // Jeton refusé : l'effacer (toujours celui utilisé, vérifié ci-dessus).
        this.auth.clearHomeServiceToken();
        return 'AUTH_REQUIRED';
      }
      // 403 : rôle stocké périmé.
      if (error instanceof HttpErrorResponse && error.status === 403) return 'AUTH_REQUIRED';
      return 'ERROR';
    }
    if (this.changed(accountId, token)) return 'ERROR';
    if (!body || typeof body.accountId !== 'number') return 'ERROR';
    if (body.accountId !== accountId) {
      this.auth.clearHomeServiceToken();
      return 'AUTH_REQUIRED';
    }
    const type = body.professionalType;
    if (type === 'INDEPENDENT') return 'INDEPENDENT';
    if (type !== 'DIRECTOR' && type !== 'EMPLOYEE') return 'ERROR';
    return this.verifyTeam(type, accountId, token, retried, run);
  }

  private async verifyTeam(type: 'DIRECTOR' | 'EMPLOYEE', accountId: number, token: string, retried: boolean, run: { revision: number }): Promise<ProfessionalAccessResult> {
    if (this.changed(accountId, token)) return 'ERROR';
    const teamSession = this.team.session();
    if (!teamSession || teamSession.userId !== accountId || !(Date.parse(teamSession.expiresAt) > Date.now())) {
      this.team.clear();
      run.revision = this.team.revision();
      return 'TEAM_AUTH_REQUIRED';
    }
    try {
      const context = await firstValueFrom(this.team.me());
      if (context && typeof context.director === 'boolean' && context.director === (type === 'DIRECTOR')) return type;
    } catch (error) {
      run.revision = this.team.revision();
      if (this.changed(accountId, token)) return 'ERROR';
      if (error instanceof HttpErrorResponse && error.status === 401) return 'TEAM_AUTH_REQUIRED';
      if (!(error instanceof HttpErrorResponse && (error.status === 403 || error.status === 404))) {
        return this.team.session() ? 'ERROR' : 'TEAM_AUTH_REQUIRED';
      }
    }
    if (this.changed(accountId, token)) return 'ERROR';
    // Espace équipe refusé ou incohérent : aucun contexte d'un ancien centre n'est conservé.
    this.team.workspace.set(null);
    // Une seule nouvelle classification, puis erreur.
    return retried ? 'ERROR' : this.classify(true, run);
  }
}
