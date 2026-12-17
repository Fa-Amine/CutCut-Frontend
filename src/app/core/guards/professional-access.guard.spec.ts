import { Component, WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { ProfessionalAccessResult, ProfessionalAccessService } from '../services/professional-access.service';
import { SessionService, UserRole } from '../services/session.service';
import { TeamService } from '../services/team.service';
import { barberGuard } from './barber.guard';
import { guestGuard } from './guest.guard';
import { professionalEntryGuard, professionalSpaceGuard } from './professional-access.guard';

@Component({ standalone: true, template: '' })
class BlankComponent {}

describe('Gardes d’accès professionnel (web)', () => {
  let role: WritableSignal<UserRole>;
  let access: jasmine.SpyObj<ProfessionalAccessService>;
  let router: Router;

  function setup(userRole: UserRole) {
    role = signal<UserRole>(userRole);
    access = jasmine.createSpyObj<ProfessionalAccessService>('ProfessionalAccessService', ['resolve', 'invalidate']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'login', component: BlankComponent, canActivate: [guestGuard] },
          { path: 'barber/dashboard', component: BlankComponent, canActivate: [barberGuard] },
          { path: 'establishment/dashboard', component: BlankComponent, canActivate: [professionalSpaceGuard], data: { professionalType: 'DIRECTOR' } },
          { path: 'employee/dashboard', component: BlankComponent, canActivate: [professionalSpaceGuard], data: { professionalType: 'EMPLOYEE' } },
          { path: 'espace-pro', component: BlankComponent, canActivate: [professionalEntryGuard] },
          { path: 'admin/dashboard', component: BlankComponent },
          { path: '', component: BlankComponent },
        ]),
        { provide: ProfessionalAccessService, useValue: access },
        { provide: SessionService, useValue: {
          isBarber: () => role() === 'BARBER', isAdmin: () => role() === 'ADMIN', isGuest: () => role() === 'GUEST',
          isClient: () => role() === 'CLIENT', isAuthenticated: () => role() !== 'GUEST',
        } },
        { provide: TeamService, useValue: { session: () => ({ token: 'x', userId: 1, expiresAt: '', hasTeam: true }) } },
      ],
    });
    router = TestBed.inject(Router);
  }
  function answer(result: ProfessionalAccessResult) { access.resolve.and.resolveTo(result); }
  async function go(url: string) { await router.navigateByUrl(url); return router.url; }

  it('indépendant vérifié : accès à /barber/dashboard', async () => {
    setup('BARBER'); answer('INDEPENDENT');
    expect(await go('/barber/dashboard')).toBe('/barber/dashboard');
  });

  it('directeur : /barber/dashboard redirige vers /establishment/dashboard', async () => {
    setup('BARBER'); answer('DIRECTOR');
    expect(await go('/barber/dashboard')).toBe('/establishment/dashboard');
  });

  it('employé : /barber/dashboard et /establishment/dashboard redirigent vers /employee/dashboard', async () => {
    setup('BARBER'); answer('EMPLOYEE');
    expect(await go('/barber/dashboard')).toBe('/employee/dashboard');
    expect(await go('/establishment/dashboard')).toBe('/employee/dashboard');
  });

  it('indépendant (employé retiré) : /employee/dashboard redirige vers son espace', async () => {
    setup('BARBER'); answer('INDEPENDENT');
    expect(await go('/employee/dashboard')).toBe('/barber/dashboard');
  });

  it('BARBER sans jeton : /login?redirect=<page demandée>, sans boucle', async () => {
    setup('BARBER'); answer('AUTH_REQUIRED');
    expect(await go('/barber/dashboard')).toBe('/login?redirect=%2Fbarber%2Fdashboard');
    expect(access.resolve).toHaveBeenCalledTimes(2);
  });

  it('session équipe absente ou invalide : reconnexion avec retour', async () => {
    setup('BARBER'); answer('TEAM_AUTH_REQUIRED');
    expect(await go('/establishment/dashboard?section=wallet')).toBe('/login?redirect=%2Festablishment%2Fdashboard%3Fsection%3Dwallet');
  });

  it('erreur réseau ou 5xx : page /espace-pro, jamais le dashboard indépendant', async () => {
    setup('BARBER'); answer('ERROR');
    expect(await go('/barber/dashboard')).toBe('/espace-pro?target=%2Fbarber%2Fdashboard');
    expect(await go('/login')).toBe('/login');
  });

  it('n’autorise pas /barber avant la fin de la classification', async () => {
    setup('BARBER');
    let release!: (value: ProfessionalAccessResult) => void;
    access.resolve.and.returnValue(new Promise(resolve => release = resolve));
    const decision = TestBed.runInInjectionContext(() =>
      barberGuard({} as ActivatedRouteSnapshot, { url: '/barber/dashboard' } as RouterStateSnapshot)) as Promise<boolean | UrlTree>;
    let settled = false;
    void decision.then(() => settled = true);
    await Promise.resolve(); await Promise.resolve();
    expect(settled).toBeFalse();
    release('DIRECTOR');
    const value = await decision;
    expect(value instanceof UrlTree ? router.serializeUrl(value) : value).toBe('/establishment/dashboard');
  });

  it('/login : un pro vérifié va vers son espace, sinon la connexion reste affichée', async () => {
    setup('BARBER'); answer('DIRECTOR');
    expect(await go('/login')).toBe('/establishment/dashboard');
    access.resolve.and.resolveTo('AUTH_REQUIRED');
    expect(await go('/login')).toBe('/login');
    access.resolve.and.resolveTo('TEAM_AUTH_REQUIRED');
    expect(await go('/')).toBe('/');
    expect(await go('/login')).toBe('/login');
  });

  it('/espace-pro suit une cible interne autorisée et ignore une cible externe', async () => {
    setup('BARBER'); answer('INDEPENDENT');
    expect(await go('/espace-pro?target=%2Fbarber%2Fdashboard')).toBe('/barber/dashboard');
    expect(await go('/espace-pro?target=%2F%2Fevil.com')).toBe('/barber/dashboard');
    access.resolve.and.resolveTo('AUTH_REQUIRED');
    expect(await go('/espace-pro?target=https%3A%2F%2Fevil.com')).toBe('/login');
  });

  it('client et administrateur ne sont pas classés', async () => {
    setup('CLIENT');
    expect(await go('/barber/dashboard')).toBe('/');
    expect(await go('/login')).toBe('/');
    role.set('ADMIN');
    expect(await go('/login')).toBe('/admin/dashboard');
    expect(await go('/establishment/dashboard')).toBe('/');
    expect(access.resolve).not.toHaveBeenCalled();
  });

  it('visiteur : /login reste accessible et les espaces pro demandent la connexion', async () => {
    setup('GUEST');
    expect(await go('/login')).toBe('/login');
    expect(await go('/employee/dashboard')).toBe('/login?redirect=%2Femployee%2Fdashboard');
    expect(access.resolve).not.toHaveBeenCalled();
  });
});
