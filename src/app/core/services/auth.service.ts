import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, map, tap, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AuthResponse,
  DeletionProof,
  GoogleRegistrationNeeded,
  LoginRequest,
  RegisterBarberRequest,
  RegisterClientRequest,
  RegisterEstablishmentRequest
} from '../models/auth.models';
import { SessionService } from './session.service';
import { TeamService } from './team.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly team = inject(TeamService);
  private readonly baseUrl = environment.apiBaseUrl;

  login(payload: LoginRequest): Observable<AuthResponse> {
    return this.authenticate('/auth/login', { ...payload, email: normalize(payload.email) });
  }

  /** Ouvre la session, ou indique que le téléphone manque pour créer le compte. */
  google(credential: string): Observable<AuthResponse | GoogleRegistrationNeeded> {
    return this.http.post<AuthResponse | GoogleRegistrationNeeded>(`${this.baseUrl}/auth/google`, { credential }).pipe(
      timeout(20000),
      map(response => 'needsRegistration' in response ? response : this.accept(response, '/auth/google', false)),
    );
  }

  registerWithGoogle(credential: string, name: string, phone: string): Observable<AuthResponse> {
    return this.authenticate('/auth/google/register', { credential, name, phone });
  }

  registerClient(payload: RegisterClientRequest): Observable<AuthResponse> {
    return this.authenticate('/auth/register/client', { ...payload, email: normalize(payload.email) });
  }

  registerBarber(payload: RegisterBarberRequest): Observable<AuthResponse> {
    return this.authenticate('/auth/register/barber', { ...payload, email: normalize(payload.email) });
  }

  /** Compte, centre et directeur créés en une seule transaction côté serveur. */
  registerEstablishment(payload: RegisterEstablishmentRequest): Observable<AuthResponse> {
    return this.authenticate('/auth/register/establishment', { ...payload, email: normalize(payload.email) }, true);
  }

  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/auth/password-reset/request`, { email: normalize(email) }).pipe(timeout(30000));
  }

  resetPassword(email: string, code: string, newPassword: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      `${this.baseUrl}/auth/password-reset/confirm`, { email: normalize(email), code: code.trim(), newPassword }).pipe(
      timeout(20000),
      // Le serveur a fermé toutes les sessions du compte.
      tap(() => this.closeLocal()),
    );
  }

  /** Déconnexion immédiate sur le navigateur ; le jeton est ensuite révoqué sur le serveur, au mieux. */
  logout(): void {
    const token = this.session.token();
    this.closeLocal();
    if (!token) return;
    this.http.post<void>(`${this.baseUrl}/home-service/auth/logout`, null, {
      headers: new HttpHeaders({ Authorization: `Bearer ${token}` }),
    }).subscribe({ error: () => undefined });
  }

  /** Suppression définitive. Le serveur vérifie le mot de passe (ou Google) et révoque toutes les sessions. */
  deleteAccount(proof: DeletionProof): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/account/delete`, proof).pipe(
      timeout(30000),
      map(() => this.closeLocal()),
    );
  }

  getHomeServiceToken(): string | null { return this.session.token(); }
  clearHomeServiceToken(): void { this.closeLocal(); }
  isLoggedIn(): boolean { return this.session.isAuthenticated(); }

  private authenticate(path: string, body: object, hasTeam = false): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(this.baseUrl + path, body).pipe(
      timeout(20000),
      map(response => this.accept(response, path, hasTeam)),
    );
  }

  private accept(response: AuthResponse, path: string, hasTeam: boolean): AuthResponse {
    if (!this.session.open(response)) {
      throw new Error(path.includes('/register')
        ? 'Ton compte a été créé, mais la connexion automatique a échoué. Ouvre Connexion et utilise tes identifiants.'
        : 'Le serveur n’a pas retourné une session complète. Réessaie dans un instant.');
    }
    this.team.adopt(hasTeam);
    return response;
  }

  private closeLocal(): void {
    this.team.clear();
    this.session.clear();
  }
}

function normalize(email: string): string { return email.trim().toLowerCase(); }

/** Message d'erreur de connexion ou d'inscription, en français (à passer dans LanguageService.tr). */
export function authError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    if (error instanceof Error && error.name !== 'TimeoutError') return error.message;
    return 'Le serveur met trop de temps à répondre. Réessaie.';
  }
  const message = typeof error.error?.message === 'string' ? error.error.message : '';
  if (error.status === 0) return 'Impossible de contacter le serveur.';
  if (error.status >= 500) return 'Erreur serveur. Veuillez réessayer plus tard.';
  if (message === 'Email already in use') return 'Un compte existe déjà avec cet email. Utilise la page Connexion.';
  if (message === 'Phone already in use') return 'Un compte existe déjà avec ce numéro. Utilise la page Connexion.';
  return message || 'Une erreur est survenue. Veuillez réessayer.';
}
