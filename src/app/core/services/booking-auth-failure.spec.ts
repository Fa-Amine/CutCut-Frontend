import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';
import { TeamService } from './team.service';
import { BOOKING_ACCESS_DENIED, BOOKING_SESSION_EXPIRED, BookingAuthFailure, KNOWN_FORBIDDEN, bookingLoginRedirect } from './booking-auth-failure';

const future = () => new Date(Date.now() + 3_600_000).toISOString();
const err = (status: number, message?: string) => new HttpErrorResponse({ status, error: message ? { message } : null });

describe('BookingAuthFailure (web)', () => {
  let helper: BookingAuthFailure;
  let auth: AuthService;
  let team: TeamService;
  let session: SessionService;
  let router: Router;

  beforeEach(() => {
    localStorage.removeItem('auth_user');
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    helper = TestBed.inject(BookingAuthFailure);
    auth = TestBed.inject(AuthService);
    team = TestBed.inject(TeamService);
    session = TestBed.inject(SessionService);
    router = TestBed.inject(Router);
    session.setSession({ id: 1, name: 'A', email: 'a@x.test', phone: '', role: 'CLIENT' });
    team.session.set({ token: 'tok-A', userId: 1, expiresAt: future(), hasTeam: false });
    spyOn(auth, 'logout').and.callFake(() => { team.session.set(null); session.clearSession(); });
    spyOn(router, 'navigate').and.resolveTo(true);
  });
  afterEach(() => { session.clearSession(); team.session.set(null); });

  it('accepte seulement les retours déjà autorisés par la page de connexion', () => {
    expect(bookingLoginRedirect('/centres/12')).toBe('/centres/12');
    expect(bookingLoginRedirect('/barber/bookings')).toBe('/barber/bookings');
    expect(bookingLoginRedirect('/bookings')).toBeNull();
    expect(bookingLoginRedirect('/barbers/4')).toBeNull();
    expect(bookingLoginRedirect('//evil.test/x')).toBeNull();
    expect(bookingLoginRedirect('https://evil.test')).toBeNull();
    expect(bookingLoginRedirect('/centres/0')).toBeNull();
    expect(bookingLoginRedirect('/profile')).toBe('/profile');
    expect(bookingLoginRedirect('/profile?x=1')).toBeNull();
    expect(bookingLoginRedirect('/profile/2')).toBeNull();
  });

  it('401 de la session courante : déconnexion locale et reconnexion avec retour autorisé', () => {
    const used = helper.capture();
    const outcome = helper.handle(err(401, BOOKING_SESSION_EXPIRED), used, '/centres/7');
    expect(outcome).toEqual({ kind: 'expired', message: BOOKING_SESSION_EXPIRED });
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/centres/7' } });
  });

  it('401 sur une route non autorisée : reconnexion sans paramètre de retour', () => {
    helper.handle(err(401), helper.capture(), '/bookings');
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], {});
  });

  it('401 tardif après changement de session : ignoré, la nouvelle session est conservée', () => {
    const used = helper.capture();
    team.session.set({ token: 'tok-B', userId: 2, expiresAt: future(), hasTeam: false });
    session.setSession({ id: 2, name: 'B', email: 'b@x.test', phone: '', role: 'CLIENT' });
    expect(helper.handle(err(401), used).kind).toBe('stale');
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(team.session()?.token).toBe('tok-B');
  });

  it('second 401 concurrent après une première invalidation : ignoré (pas de redirection répétée)', () => {
    const used = helper.capture();
    helper.handle(err(401), used, '/centres/7');
    expect(helper.handle(err(401), used, '/centres/7').kind).toBe('stale');
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('403 : message court du serveur ou « Accès refusé », sans déconnexion ni navigation', () => {
    const used = helper.capture();
    expect(helper.handle(err(403, 'Utilisez le tableau de bord Équipe pour cette action.'), used))
      .toEqual({ kind: 'forbidden', message: 'Utilisez le tableau de bord Équipe pour cette action.' });
    expect(helper.handle(err(403, 'détail inattendu id=42 email=x@y'), used))
      .toEqual({ kind: 'forbidden', message: BOOKING_ACCESS_DENIED });
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('403 : liste fermée exacte des messages serveur ; les anciens messages de propriété ne sont plus relayés', () => {
    const used = helper.capture();
    expect([...KNOWN_FORBIDDEN]).toEqual([
      'Seul un compte client peut réserver.',
      'Réservez avec votre propre compte client.',
      'Accès refusé aux réservations de ce client.',
      'Action réservée au client de la réservation.',
      'Ces réservations appartiennent à un autre professionnel.',
      'Utilisez le tableau de bord Équipe pour cette action.',
      'Action réservée au professionnel de cette réservation.',
    ]);
    for (const message of KNOWN_FORBIDDEN) {
      expect(helper.handle(err(403, message), used)).toEqual({ kind: 'forbidden', message });
    }
    for (const removed of ["Cette réservation n'appartient pas à votre compte.", "Cette réservation n'appartient pas à votre compte professionnel."]) {
      expect(helper.handle(err(403, removed), used)).toEqual({ kind: 'forbidden', message: BOOKING_ACCESS_DENIED });
    }
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('404 « Réservation introuvable. » : traitement existant, ni déconnexion ni navigation', () => {
    expect(helper.handle(err(404, 'Réservation introuvable.'), helper.capture()).kind).toBe('other');
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('404/409/500 : laissés au traitement existant', () => {
    for (const status of [0, 404, 409, 500]) expect(helper.handle(err(status), helper.capture()).kind).toBe('other');
    expect(auth.logout).not.toHaveBeenCalled();
  });
});
