import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';
import { LanguageService } from './language.service';
import { safeProfessionalRedirect } from './professional-access.service';

/*
 * Refus d'authentification ou d'autorisation des routes /api/bookings.
 * 401 : session absente, invalide ou expirée -> déconnexion locale puis reconnexion,
 *       seulement si la session utilisée par la requête est toujours la session actuelle.
 * 403 : session valide mais action interdite -> message, sans déconnexion ni navigation.
 * Aucune nouvelle tentative : l'appelant ne relance rien après un refus.
 */
export const BOOKING_SESSION_EXPIRED = 'Session absente ou expirée : reconnectez-vous pour gérer vos réservations.';

// Messages courts du serveur, sans donnée personnelle : affichés tels quels.
// Liste fermée : une réservation absente ou d'un autre compte renvoie un 404 générique, traité ailleurs.
export const KNOWN_FORBIDDEN: ReadonlySet<string> = new Set([
  'Seul un compte client peut réserver.',
  'Réservez avec votre propre compte client.',
  'Accès refusé aux réservations de ce client.',
  'Action réservée au client de la réservation.',
  'Ces réservations appartiennent à un autre professionnel.',
  'Utilisez le tableau de bord Équipe pour cette action.',
  'Action réservée au professionnel de cette réservation.',
]);

export type BookingSessionSnapshot = { readonly userId: number | null; readonly token: string | null };
export type BookingAuthOutcome =
  | { kind: 'expired'; message: string }
  | { kind: 'stale' }
  | { kind: 'forbidden'; message: string }
  | { kind: 'other' };

/** Retour après reconnexion, limité aux routes déjà acceptées par la page de connexion. */
export function bookingLoginRedirect(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  if (/^\/centres\/[1-9]\d*$/.test(url)) return url;
  return safeProfessionalRedirect(url);
}

@Injectable({ providedIn: 'root' })
export class BookingAuthFailure {
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly lang = inject(LanguageService);
  private readonly router = inject(Router);

  /** Session utilisée par la requête : à capturer juste avant l'appel. */
  capture(): BookingSessionSnapshot {
    const id = Number(this.session.user()?.id);
    return { userId: Number.isSafeInteger(id) && id > 0 ? id : null, token: this.session.token() };
  }

  /**
   * Interprète un refus d'une action explicite.
   * `returnTo` : route interne à proposer après reconnexion (par défaut la route courante).
   */
  handle(error: unknown, used: BookingSessionSnapshot, returnTo?: string): BookingAuthOutcome {
    const status = (error as { status?: number } | null)?.status;
    const reason = (error as { error?: { message?: unknown } } | null)?.error?.message;
    if (status === 403) {
      return { kind: 'forbidden', message: typeof reason === 'string' && KNOWN_FORBIDDEN.has(reason) ? reason : this.lang.copy().accessDenied };
    }
    if (status !== 401) return { kind: 'other' };
    if (!this.isCurrent(used)) return { kind: 'stale' };
    this.auth.logout();
    const redirect = bookingLoginRedirect(returnTo ?? this.router.url);
    void this.router.navigate(['/login'], redirect ? { queryParams: { redirect }, replaceUrl: true } : { replaceUrl: true });
    return { kind: 'expired', message: reason === BOOKING_SESSION_EXPIRED ? reason : this.lang.copy().sessionExpired };
  }

  private isCurrent(used: BookingSessionSnapshot): boolean {
    const now = this.capture();
    return now.userId === used.userId && now.token === used.token;
  }
}
