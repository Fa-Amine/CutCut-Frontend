import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';
import { TeamService } from './team.service';
import { safeProfessionalRedirect } from './professional-access.service';

/*
 * Refus d'authentification ou d'autorisation des routes /api/bookings.
 * 401 : session absente, invalide ou expirée -> déconnexion locale puis reconnexion,
 *       seulement si la session utilisée par la requête est toujours la session actuelle.
 * 403 : session valide mais action interdite -> message, sans déconnexion ni navigation.
 * Aucune nouvelle tentative : l'appelant ne relance rien après un refus.
 */
export const BOOKING_SESSION_EXPIRED = 'Session absente ou expirée : reconnectez-vous pour gérer vos réservations.';
export const BOOKING_ACCESS_DENIED = 'Accès refusé.';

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

/** Retours internes fixes acceptés pour un compte client : fiche d'un centre, profil client. */
export const CLIENT_RETURN_PATH = /^\/(?:centres\/[1-9]\d*|profile)$/;

/** Retour après reconnexion, limité aux routes déjà acceptées par la page de connexion. */
export function bookingLoginRedirect(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  if (CLIENT_RETURN_PATH.test(url)) return url;
  return safeProfessionalRedirect(url);
}

@Injectable({ providedIn: 'root' })
export class BookingAuthFailure {
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly team = inject(TeamService);
  private readonly router = inject(Router);

  /** Session utilisée par la requête : à capturer juste avant l'appel. */
  capture(): BookingSessionSnapshot {
    return { userId: this.session.userId(), token: this.team.session()?.token ?? null };
  }

  /**
   * Interprète un refus d'une action explicite.
   * `returnTo` : route interne à proposer après reconnexion (par défaut la route courante).
   */
  handle(error: unknown, used: BookingSessionSnapshot, returnTo?: string): BookingAuthOutcome {
    const status = (error as { status?: number } | null)?.status;
    if (status === 403) {
      const reason = (error as { error?: { message?: unknown } }).error?.message;
      return { kind: 'forbidden', message: typeof reason === 'string' && KNOWN_FORBIDDEN.has(reason) ? reason : BOOKING_ACCESS_DENIED };
    }
    if (status !== 401) return { kind: 'other' };
    if (!this.isCurrent(used)) return { kind: 'stale' };
    this.auth.logout();
    const redirect = bookingLoginRedirect(returnTo ?? this.router.url);
    void this.router.navigate(['/login'], redirect ? { queryParams: { redirect } } : {});
    return { kind: 'expired', message: BOOKING_SESSION_EXPIRED };
  }

  private isCurrent(used: BookingSessionSnapshot): boolean {
    const now = this.capture();
    return now.userId === used.userId && now.token === used.token;
  }
}
