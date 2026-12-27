import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  BarberProfile,
  ClientProfile,
  UpdateBarberRequest,
  UpdateClientRequest
} from '../models/profile.models';
import { BOOKING_ACCESS_DENIED, BookingAuthFailure, BookingSessionSnapshot } from './booking-auth-failure';

/*
 * Modification du profil (PUT /clients/{id}, PUT /barbers/{id}) : session équipe du propriétaire exigée par le serveur.
 * 401 : déconnexion locale et reconnexion (BookingAuthFailure), sans renvoi automatique de la modification.
 * 403 : « Accès refusé. », sans déconnexion. 400 : message du serveur, formulaire conservé.
 * Ces contrôles d'interface ne remplacent pas l'autorisation du serveur.
 */
export const PROFILE_SESSION_EXPIRED = 'Session absente ou expirée : reconnectez-vous pour modifier votre profil.';
export const PROFILE_SAVE_FAILED = 'Impossible de mettre a jour le profil.';
export const PROFILE_LOAD_SESSION_EXPIRED = 'Session absente ou expirée : reconnectez-vous pour consulter votre profil.';

/** Même compte et même jeton qu'au moment de l'envoi. */
export function sameProfileSession(a: BookingSessionSnapshot, b: BookingSessionSnapshot): boolean {
  return a.userId === b.userId && a.token === b.token;
}

/** Session équipe non expirée appartenant au compte courant ; sinon le serveur répondrait 401. */
export function hasOwnerSession(session: { userId: number; expiresAt: string } | null, userId: number): boolean {
  return !!session && session.userId === userId && Date.parse(session.expiresAt) > Date.now();
}

/** Message à afficher près du bouton, ou '' si la réponse ne concerne plus la session actuelle. */
export function profileSaveFailure(error: unknown, used: BookingSessionSnapshot, returnTo: string, auth: BookingAuthFailure): string {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401) return auth.handle(error, used, returnTo).kind === 'expired' ? PROFILE_SESSION_EXPIRED : '';
  if (status === 403) return BOOKING_ACCESS_DENIED;
  const reason = (error as { error?: { message?: unknown } } | null)?.error?.message;
  if (status === 400 && typeof reason === 'string' && reason.trim()) return reason.trim();
  return PROFILE_SAVE_FAILED;
}

/**
 * Chargement du profil privé (GET /barbers/me), sans nouvelle tentative automatique.
 * 401 : déconnexion et reconnexion (ou '' si la session a changé) ; 403 : « Accès refusé. » ; autre : `fallback`.
 */
export function profileLoadFailure(error: unknown, used: BookingSessionSnapshot, returnTo: string, auth: BookingAuthFailure, fallback: string): string {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401) return auth.handle(error, used, returnTo).kind === 'expired' ? PROFILE_LOAD_SESSION_EXPIRED : '';
  if (status === 403) return BOOKING_ACCESS_DENIED;
  return fallback;
}

@Injectable({
  providedIn: 'root'
})
export class ProfileService {
  private http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  getClientProfile(clientId: number): Observable<ClientProfile> {
    return this.http.get<ClientProfile>(`${this.baseUrl}/clients/${clientId}`);
  }

  updateClientProfile(clientId: number, payload: UpdateClientRequest): Observable<ClientProfile> {
    return this.http.put<ClientProfile>(`${this.baseUrl}/clients/${clientId}`, payload);
  }

  /**
   * Profil privé du propriétaire (GET /barbers/me) : identité tirée de la session équipe côté serveur, aucun id envoyé.
   * 401 : session absente ou expirée ; 403 : compte non concerné (client, admin, directeur, profil membre).
   * La fiche publique GET /barbers/{id} ne contient ni email, ni téléphone, ni solde.
   */
  getBarberProfile(): Observable<BarberProfile> {
    return this.http.get<BarberProfile>(`${this.baseUrl}/barbers/me`);
  }

  updateBarberProfile(barberId: number, payload: UpdateBarberRequest): Observable<BarberProfile> {
    return this.http.put<BarberProfile>(`${this.baseUrl}/barbers/${barberId}`, payload);
  }
}