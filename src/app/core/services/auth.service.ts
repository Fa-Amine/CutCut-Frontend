import { TeamService } from './team.service';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap, switchMap, map, catchError, throwError, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AuthResponse,
  LoginRequest,
  RegisterBarberRequest,
  RegisterClientRequest,
  RegisterEstablishmentRequest,
  RegisterEstablishmentResponse
} from '../models/auth.models';
import { PrivateHomeService } from './private-home-service.service';
import { SessionService } from './session.service';
import { scheduleStorageKey } from './availability.service';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private team = inject(TeamService);
  private sessionService = inject(SessionService);
  private privateHome = inject(PrivateHomeService);
  private readonly baseUrl = environment.apiBaseUrl;

  login(payload: LoginRequest): Observable<AuthResponse> {
    this.privateHome.lock();
    this.sessionService.clearSession();
    return this.http.post<AuthResponse>(`${this.baseUrl}/auth/login`, payload).pipe(
      switchMap(response => this.team.login(payload.email,payload.password).pipe(map(() => response))),
      tap((response) => {
        this.privateHome.lock();
        this.sessionService.setSession(response);
        this.privateHome.acceptLogin(response);
      })
    );
  }

  registerClient(payload: RegisterClientRequest): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/auth/register/client`, payload).pipe(
      switchMap(response => this.team.login(payload.email,payload.password).pipe(map(() => response), catchError(() => throwError(() => new Error("Compte créé. La connexion automatique a échoué : utilisez Connexion avec vos identifiants."))))),
      tap((response) => {
        this.privateHome.lock();
        this.sessionService.setSession(response);
        this.privateHome.acceptLogin(response);
      })
    );
  }

  registerBarber(payload: RegisterBarberRequest): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/auth/register/barber`, payload).pipe(
      switchMap(response => this.team.login(payload.email,payload.password).pipe(map(() => response), catchError(() => throwError(() => new Error("Compte créé. La connexion automatique a échoué : utilisez Connexion avec vos identifiants."))))),
      tap((response) => {
        this.privateHome.lock();
        this.sessionService.setSession(response);
        this.privateHome.acceptLogin(response);
      })
    );
  }

  /*
   * Inscription d'un centre en une seule requête : compte, centre, membre directeur,
   * jeton porteur et session équipe sont créés ensemble côté serveur.
   * Aucune connexion équipe ni création de centre supplémentaire ; aucune relance automatique.
   */
  registerEstablishment(payload: RegisterEstablishmentRequest): Observable<AuthResponse> {
    return this.http.post<RegisterEstablishmentResponse>(`${this.baseUrl}/auth/register/establishment`, payload).pipe(
      timeout(15000),
      map(({ teamSession, ...account }) => {
        if (!teamSession || typeof teamSession.token !== 'string' || !teamSession.token ||
            teamSession.userId !== account.id || !(Date.parse(teamSession.expiresAt) > Date.now())) {
          throw new Error("Compte créé. La connexion automatique a échoué : utilisez Connexion avec vos identifiants.");
        }
        this.team.acceptSession(teamSession);
        this.privateHome.lock();
        this.sessionService.setSession(account);
        this.privateHome.acceptLogin(account);
        return account;
      })
    );
  }

  // ✅ Demande de code de réinitialisation
  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      `${this.baseUrl}/auth/password-reset/request`,
      { email }
    );
  }

  // ✅ Réinitialisation avec code
  resetPassword(email: string, code: string, newPassword: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      `${this.baseUrl}/auth/password-reset/confirm`,
      { email, code, newPassword }
    );
  }

  logout(): void {
    // Compte qui se déconnecte, lu avant que la session ne soit remise à null.
    const userId = this.sessionService.userId();
    this.team.clear();
    this.privateHome.lock();
    this.sessionService.logout();
    // Copie locale du planning de ce seul compte ; les autres clés restent intactes.
    if (userId != null) {
      try { localStorage.removeItem(scheduleStorageKey(userId)); } catch {}
    }
  }
}