import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import {
  ESTABLISHMENT_ACCOUNT_EXISTS,
  ESTABLISHMENT_UNCONFIRMED,
  RegisterComponent
} from './register.component';
import { ProfessionalAccessService } from '../../../core/services/professional-access.service';

describe('RegisterComponent – inscription atomique d’un centre', () => {
  const TOKEN = 'A'.repeat(43);
  let http: HttpTestingController;
  let router: Router;
  let access: ProfessionalAccessService;

  function clearStorage() {
    localStorage.removeItem('auth_user');
    sessionStorage.removeItem('cutcut_home_session');
    sessionStorage.removeItem('cutcut_team_session');
  }

  function create(mode: 'ESTABLISHMENT' | 'INDEPENDENT' = 'ESTABLISHMENT') {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    component.setRole('BARBER');
    component.businessMode = mode;
    component.centreActivity = 'SPA';
    component.registerForm.patchValue({
      name: 'Directrice', email: 'centre@test.ma', phone: '0600000000',
      password: 'secret123', confirmPassword: 'secret123', shopName: 'Centre Atlas'
    });
    return { fixture, component };
  }

  function success(id = 41) {
    return {
      id, name: 'Directrice', email: 'centre@test.ma', phone: '0600000000', role: 'BARBER',
      homeServiceToken: TOKEN,
      teamSession: { token: 'team-token', userId: id, expiresAt: new Date(Date.now() + 3_600_000).toISOString(), hasTeam: true }
    };
  }

  function expectNoOtherCalls() {
    http.expectNone(r => r.url.includes('/auth/register/barber'));
    http.expectNone(r => r.url.includes('/team/auth/login'));
    http.expectNone(r => r.url.includes('/team/establishments'));
    http.expectNone(r => r.url.includes('/team/me'));
  }

  function expectNoSession() {
    expect(localStorage.getItem('auth_user')).toBeNull();
    expect(sessionStorage.getItem('cutcut_home_session')).toBeNull();
    expect(sessionStorage.getItem('cutcut_team_session')).toBeNull();
  }

  beforeEach(() => {
    clearStorage();
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    access = TestBed.inject(ProfessionalAccessService);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(access, 'invalidate').and.callThrough();
  });

  afterEach(() => clearStorage());

  it('envoie une seule requête vers /auth/register/establishment avec establishmentName et activity', () => {
    const { component } = create();
    component.onSubmit();
    const req = http.expectOne('/api/auth/register/establishment');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(jasmine.objectContaining({
      name: 'Directrice', email: 'centre@test.ma', phone: '0600000000', password: 'secret123',
      shopName: 'Centre Atlas', category: 'BOTH', establishmentName: 'Centre Atlas', activity: 'SPA'
    }));
    expectNoOtherCalls();
  });

  it('200 : enregistre jeton porteur et session équipe, invalide la classification et ouvre le dashboard via sa garde', fakeAsync(() => {
    const { component } = create();
    component.onSubmit();
    http.expectOne('/api/auth/register/establishment').flush(success());
    flush();
    expectNoOtherCalls();
    expect(JSON.parse(localStorage.getItem('auth_user')!)).toEqual(jasmine.objectContaining({ id: 41, role: 'BARBER' }));
    expect(localStorage.getItem('auth_user')).not.toContain(TOKEN);
    expect(JSON.parse(sessionStorage.getItem('cutcut_home_session')!)).toEqual(jasmine.objectContaining({ owner: 41, token: TOKEN }));
    expect(JSON.parse(sessionStorage.getItem('cutcut_team_session')!)).toEqual(jasmine.objectContaining({ token: 'team-token', userId: 41, hasTeam: true }));
    expect(access.invalidate).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/establishment/dashboard');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.isLoading()).toBeFalse();
  }));

  it('409 : message dédié avec lien de connexion, aucune session', fakeAsync(() => {
    const { fixture, component } = create();
    component.onSubmit();
    http.expectOne('/api/auth/register/establishment').flush({ message: 'x' }, { status: 409, statusText: 'Conflict' });
    flush();
    expect(component.establishmentError()).toEqual({ message: ESTABLISHMENT_ACCOUNT_EXISTS, suggestLogin: true });
    fixture.detectChanges();
    const block: HTMLElement = fixture.nativeElement.querySelector('.submit-outcome');
    expect(block.getAttribute('role')).toBe('alert');
    expect(block.querySelector('a')?.getAttribute('href')).toBe('/login');
    expectNoSession();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(component.isLoading()).toBeFalse();
  }));

  it('400 : affiche le message de validation du serveur, sans le présenter comme un compte existant', fakeAsync(() => {
    const { component } = create();
    component.onSubmit();
    http.expectOne('/api/auth/register/establishment')
      .flush({ message: 'Nom du centre invalide.' }, { status: 400, statusText: 'Bad Request' });
    flush();
    expect(component.establishmentError()).toEqual({ message: 'Nom du centre invalide.', suggestLogin: false });
    expectNoSession();
  }));

  for (const status of [0, 500, 502, 503, 504]) {
    it(`statut ${status} : résultat non confirmé, aucune relance ni session`, fakeAsync(() => {
      const { component } = create();
      component.onSubmit();
      const req = http.expectOne('/api/auth/register/establishment');
      if (status === 0) req.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
      else req.flush({ message: 'Un compte existe déjà' }, { status, statusText: 'Server Error' });
      flush();
      expect(component.establishmentError()).toEqual({ message: ESTABLISHMENT_UNCONFIRMED, suggestLogin: true });
      http.expectNone('/api/auth/register/establishment');
      expectNoOtherCalls();
      expectNoSession();
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(component.isLoading()).toBeFalse();
    }));
  }

  it('délai dépassé : résultat non confirmé, aucune relance ni session', fakeAsync(() => {
    const { component } = create();
    component.onSubmit();
    const req = http.expectOne('/api/auth/register/establishment');
    tick(15001);
    expect(req.cancelled).toBeTrue();
    expect(component.establishmentError()).toEqual({ message: ESTABLISHMENT_UNCONFIRMED, suggestLogin: true });
    http.expectNone('/api/auth/register/establishment');
    expectNoSession();
  }));

  it('double clic : un seul envoi, bouton désactivé pendant l’envoi puis réactivé après erreur', fakeAsync(() => {
    const { fixture, component } = create();
    component.onSubmit();
    component.onSubmit();
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');
    expect(button.disabled).toBeTrue();
    const requests = http.match('/api/auth/register/establishment');
    expect(requests.length).toBe(1);
    requests[0].flush({ message: 'Invalide' }, { status: 400, statusText: 'Bad Request' });
    flush();
    fixture.detectChanges();
    expect(button.disabled).toBeFalse();
  }));

  it('mode indépendant : appelle toujours /auth/register/barber, jamais le nouvel endpoint', () => {
    const { component } = create('INDEPENDENT');
    component.onSubmit();
    const req = http.expectOne('/api/auth/register/barber');
    expect(req.request.body.establishmentName).toBeUndefined();
    expect(req.request.body.category).toBe('HOMME');
    http.expectNone('/api/auth/register/establishment');
  });
});
