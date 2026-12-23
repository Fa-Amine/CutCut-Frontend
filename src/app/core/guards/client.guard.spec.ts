import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, CanActivateFn, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { SessionService } from '../services/session.service';
import { ProfessionalAccessResult, ProfessionalAccessService } from '../services/professional-access.service';
import { clientGuard, clientProfileGuard } from './client.guard';
import { barberGuard } from './barber.guard';

describe('clientGuard', () => {
  const executeGuard: CanActivateFn = (...guardParameters) =>
      TestBed.runInInjectionContext(() => clientGuard(...guardParameters));

  beforeEach(() => {
    TestBed.configureTestingModule({});
  });

  it('should be created', () => {
    expect(executeGuard).toBeTruthy();
  });
});

/*
 * Routes de profil : /profile réservé au client ; un professionnel passe par /barber/profile,
 * dont la garde existante oriente directeur et employé vers leur tableau de bord.
 */
describe('Gardes des routes de profil (web)', () => {
  let session: SessionService;
  let router: Router;
  let access: jasmine.SpyObj<ProfessionalAccessService>;
  const route = {} as ActivatedRouteSnapshot;
  const state = (url: string) => ({ url } as RouterStateSnapshot);
  const url = (value: unknown) => value instanceof UrlTree ? router.serializeUrl(value) : value;
  const profile = () => TestBed.runInInjectionContext(() => clientProfileGuard(route, state('/profile')));
  const barberProfile = () => TestBed.runInInjectionContext(() => barberGuard(route, state('/barber/profile')) as Promise<unknown>);
  const as = (role: string) => session.setSession({ id: 5, name: 'X', email: 'x@x.test', phone: '', role } as any);

  beforeEach(() => {
    access = jasmine.createSpyObj<ProfessionalAccessService>('ProfessionalAccessService', ['resolve']);
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: ProfessionalAccessService, useValue: access }] });
    session = TestBed.inject(SessionService);
    router = TestBed.inject(Router);
  });
  afterEach(() => session.clearSession());

  it('client : /profile autorisé', () => {
    as('CLIENT');
    expect(profile()).toBeTrue();
  });

  it('professionnel : /profile redirigé vers /barber/profile', () => {
    as('BARBER');
    expect(url(profile())).toBe('/barber/profile');
  });

  it('visiteur : /profile redirigé vers la connexion avec retour /profile', () => {
    session.clearSession();
    expect(url(profile())).toBe('/login?redirect=%2Fprofile');
  });

  it('administrateur : /profile redirigé vers l’accueil', () => {
    as('ADMIN');
    expect(url(profile())).toBe('/');
  });

  it('indépendant vérifié : /barber/profile autorisé', async () => {
    as('BARBER');
    access.resolve.and.resolveTo('INDEPENDENT');
    expect(await barberProfile()).toBeTrue();
  });

  const pro: [ProfessionalAccessResult, string][] = [['DIRECTOR', '/establishment/dashboard'], ['EMPLOYEE', '/employee/dashboard']];
  for (const [type, destination] of pro) {
    it(`${type} : /barber/profile redirigé vers ${destination}`, async () => {
      as('BARBER');
      access.resolve.and.resolveTo(type);
      expect(url(await barberProfile())).toBe(destination);
    });
  }

  it('client : /barber/profile refusé (accueil)', async () => {
    as('CLIENT');
    expect(url(await barberProfile())).toBe('/');
    expect(access.resolve).not.toHaveBeenCalled();
  });
});
