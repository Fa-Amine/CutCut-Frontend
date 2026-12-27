import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AuthService } from '../../../core/services/auth.service';
import { SessionService } from '../../../core/services/session.service';
import { TeamService } from '../../../core/services/team.service';
import { authInterceptor } from '../../../core/interceptors/auth.interceptor';
import { PROFILE_LOAD_SESSION_EXPIRED, PROFILE_SESSION_EXPIRED } from '../../../core/services/profile.service';
import { BarberProfileComponent } from './barber-profile.component';

/*
 * Modification du profil indépendant (PUT /barbers/{id}, session équipe du propriétaire).
 * 401 -> déconnexion et reconnexion avec retour /barber/profile, sans renvoi ; 403 -> « Accès refusé. » ;
 * 400 -> formulaire conservé ; réponse tardive d'un ancien compte ignorée ; un seul PUT.
 * Le profil privé est chargé par GET /barbers/me (fiche publique GET /barbers/{id} sans email ni téléphone).
 */
describe('BarberProfileComponent – modification du profil indépendant', () => {
  const ID = 21;
  const future = () => new Date(Date.now() + 3_600_000).toISOString();
  const isPut = (r: { method: string; url: string }) => r.method === 'PUT' && r.url.endsWith(`/barbers/${ID}`);
  const anyPut = (r: { method: string }) => r.method === 'PUT';
  const original = { id: ID, name: 'Pro Test', email: 'pro@x.test', phone: '0611111111', shopName: 'Salon', price: 50 };

  // Carte Leaflet factice : aucun script externe chargé pendant les tests.
  const mapStub: any = { setView: () => mapStub, on: () => mapStub, remove: () => undefined };
  const leafletStub = { map: () => mapStub, tileLayer: () => ({ addTo: () => undefined }), marker: () => ({ addTo: () => ({}), setLatLng: () => undefined }) };
  let previousLeaflet: unknown;

  let fixture: ComponentFixture<BarberProfileComponent>;
  let component: BarberProfileComponent;
  let http: HttpTestingController;
  let router: Router;
  let session: SessionService;
  let team: TeamService;
  let auth: AuthService;

  const el = (): HTMLElement => fixture.nativeElement;
  const feedback = () => el().querySelector('#barber-profile-save-feedback');
  const nameInput = () => el().querySelector<HTMLInputElement>('input[formcontrolname="name"]');

  function editAndSave(name = 'Nouveau Nom'): void {
    component.startEdit();
    fixture.detectChanges();
    component.profileForm.patchValue({ name });
    component.saveProfile();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    previousLeaflet = (window as any).L;
    (window as any).L = leafletStub;
    await TestBed.configureTestingModule({
      imports: [BarberProfileComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideNoopAnimations()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    session = TestBed.inject(SessionService);
    team = TestBed.inject(TeamService);
    auth = TestBed.inject(AuthService);
    session.setSession({ id: ID, name: 'Pro Test', email: 'pro@x.test', phone: '', role: 'BARBER' } as any);
    team.session.set({ token: 'tok-A', userId: ID, expiresAt: future(), hasTeam: false });
    spyOn(auth, 'logout').and.callFake(() => { team.session.set(null); session.clearSession(); });
    spyOn(router, 'navigate').and.resolveTo(true);

    fixture = TestBed.createComponent(BarberProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(r => r.method === 'GET' && r.url.endsWith('/barbers/me')).flush(original);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/barbers/${ID}/photos`)).flush([]);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/barbers/${ID}/services`)).flush([]);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    session.clearSession();
    team.session.set(null);
    (window as any).L = previousLeaflet;
  });

  it('propriétaire : PUT avec l’identifiant et le jeton de la session, profil mis à jour', () => {
    editAndSave();
    const req = http.expectOne(isPut);
    expect(req.request.headers.get('X-Team-Token')).toBe('tok-A');
    expect(req.request.body.name).toBe('Nouveau Nom');
    req.flush({ ...original, name: 'Nouveau Nom' });
    fixture.detectChanges();
    expect(component.profile()?.name).toBe('Nouveau Nom');
    expect(component.isEditMode()).toBeFalse();
    expect(component.successMessage()).toContain('Profil mis a jour');
  });

  it('double clic : un seul PUT', () => {
    editAndSave();
    component.saveProfile();
    expect(component.isSaving()).toBeTrue();
    http.expectOne(isPut).flush(original);
  });

  it('401 : déconnexion et reconnexion vers /login?redirect=/barber/profile, sans renvoi', () => {
    editAndSave();
    http.expectOne(isPut).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/barber/profile' } });
    expect(component.saveError()).toBe(PROFILE_SESSION_EXPIRED);
    component.saveProfile();
    http.expectNone(anyPut);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('session équipe absente : reconnexion directe, aucun PUT', () => {
    team.session.set(null);
    editAndSave();
    http.expectNone(anyPut);
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/barber/profile' } });
  });

  it('403 (profil membre) : « Accès refusé. » près du bouton, sans déconnexion', () => {
    editAndSave('Saisie conservée');
    http.expectOne(isPut).flush({ message: 'Utilisez le tableau de bord Équipe pour cette action.' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(feedback()?.textContent?.trim()).toBe('Accès refusé.');
    expect(feedback()?.getAttribute('role')).toBe('alert');
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(nameInput()?.value).toBe('Saisie conservée');
  });

  it('400 : formulaire toujours visible avec les valeurs, message près du bouton', () => {
    editAndSave('Saisie conservée');
    http.expectOne(isPut).flush({ message: 'Phone already in use' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(component.errorMessage()).toBe('');
    expect(component.isEditMode()).toBeTrue();
    expect(nameInput()?.value).toBe('Saisie conservée');
    expect(feedback()?.textContent?.trim()).toBe('Phone already in use');
  });

  it('changement de compte pendant la requête : 401 et succès tardifs ignorés', () => {
    editAndSave();
    session.setSession({ id: 99, name: 'Autre', email: 'b@x.test', phone: '', role: 'BARBER' } as any);
    team.session.set({ token: 'tok-B', userId: 99, expiresAt: future(), hasTeam: false });
    http.expectOne(isPut).flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.saveError()).toBe('');
    expect(team.session()?.token).toBe('tok-B');
  });
});

/*
 * Chargement du profil privé (GET /barbers/me, session équipe du propriétaire).
 * 200 -> formulaire pré-rempli (email, téléphone), photos et services chargés avec l'id de la réponse ;
 * 401 -> reconnexion avec retour /barber/profile ; 403 -> « Accès refusé. » (role="alert") ;
 * en cas d'erreur : formulaire vide, ni photos, ni services, ni nouvelle tentative.
 */
describe('BarberProfileComponent – chargement du profil privé', () => {
  const ID = 21;
  const future = () => new Date(Date.now() + 3_600_000).toISOString();
  const isMe = (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith('/barbers/me');
  const anyGet = (r: { method: string }) => r.method === 'GET';
  const mapStub: any = { setView: () => mapStub, on: () => mapStub, remove: () => undefined };
  const leafletStub = { map: () => mapStub, tileLayer: () => ({ addTo: () => undefined }), marker: () => ({ addTo: () => ({}), setLatLng: () => undefined }) };
  let previousLeaflet: unknown;

  let fixture: ComponentFixture<BarberProfileComponent>;
  let component: BarberProfileComponent;
  let http: HttpTestingController;
  let router: Router;
  let session: SessionService;
  let team: TeamService;
  let auth: AuthService;

  const el = (): HTMLElement => fixture.nativeElement;
  const alertBox = () => el().querySelector('app-error-alert [role="alert"]');

  beforeEach(async () => {
    previousLeaflet = (window as any).L;
    (window as any).L = leafletStub;
    await TestBed.configureTestingModule({
      imports: [BarberProfileComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideNoopAnimations()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    session = TestBed.inject(SessionService);
    team = TestBed.inject(TeamService);
    auth = TestBed.inject(AuthService);
    session.setSession({ id: ID, name: 'Pro Test', email: 'pro@x.test', phone: '', role: 'BARBER' } as any);
    team.session.set({ token: 'tok-A', userId: ID, expiresAt: future(), hasTeam: false });
    spyOn(auth, 'logout').and.callFake(() => { team.session.set(null); session.clearSession(); });
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(BarberProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    session.clearSession();
    team.session.set(null);
    (window as any).L = previousLeaflet;
  });

  it('200 : un seul GET /barbers/me avec le jeton, sans id ; email et téléphone pré-remplis ; photos et services avec l’id de la réponse', () => {
    const me = http.expectOne(isMe);
    expect(me.request.headers.get('X-Team-Token')).toBe('tok-A');
    http.expectNone(r => r.url.endsWith(`/barbers/${ID}`));
    me.flush({ id: 77, name: 'Pro Test', email: 'pro@x.test', phone: '0611111111', shopName: 'Salon', price: 50, walletBalance: 12.5 });
    http.expectOne(r => r.method === 'GET' && r.url.endsWith('/barbers/77/photos')).flush([]);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith('/barbers/77/services')).flush([]);
    fixture.detectChanges();
    expect(component.profileForm.value.email).toBe('pro@x.test');
    expect(component.profileForm.value.phone).toBe('0611111111');
    expect(component.errorMessage()).toBe('');
  });

  it('401 : reconnexion vers /login?redirect=/barber/profile, formulaire vide, sans photos, services ni nouvelle tentative', () => {
    http.expectOne(isMe).flush({ message: 'Session absente ou expirée : reconnectez-vous pour consulter votre profil.' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    http.expectNone(anyGet);
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/barber/profile' } });
    expect(component.errorMessage()).toBe(PROFILE_LOAD_SESSION_EXPIRED);
    expect(component.profile()).toBeNull();
    expect(component.profileForm.value.email).toBe('');
  });

  it('403 : « Accès refusé. » dans une zone role="alert", sans déconnexion, formulaire vide, sans photos, services ni nouvelle tentative', () => {
    http.expectOne(isMe).flush({ message: 'Profil professionnel réservé au compte concerné.' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    http.expectNone(anyGet);
    expect(alertBox()?.querySelector('p')?.textContent?.trim()).toBe('Accès refusé.');
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.profile()).toBeNull();
    expect(component.profileForm.value.email).toBe('');
    expect(el().querySelector('p-card')).toBeNull();
  });

  it('autre erreur : message du serveur affiché, sans photos, services ni nouvelle tentative', () => {
    http.expectOne(isMe).flush({ message: 'Erreur serveur' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    http.expectNone(anyGet);
    expect(component.errorMessage()).toBe('Erreur serveur');
    expect(auth.logout).not.toHaveBeenCalled();
  });

  // Changement de compte (A=21 -> B=99) pendant que GET /barbers/me de A est en vol.
  const B = 99;
  const dataA = { id: ID, name: 'Compte A', email: 'a@x.test', phone: '0611111111', shopName: 'Salon A', price: 50, walletBalance: 10 };
  const dataB = { id: B, name: 'Compte B', email: 'b@x.test', phone: '0622222222', shopName: 'Salon B', price: 60, walletBalance: 20 };
  const switchToB = () => {
    session.setSession({ id: B, name: 'Compte B', email: 'b@x.test', phone: '', role: 'BARBER' } as any);
    team.session.set({ token: 'tok-B', userId: B, expiresAt: future(), hasTeam: false });
  };
  const expectScreenOfBUntouched = () => {
    expect(component.profile()).toBeNull();
    expect(component.profileForm.value.email).toBe('');
    expect(component.profileForm.value.phone).toBe('');
    expect(component.errorMessage()).toBe('');
    expect(el().querySelector('app-error-alert')).toBeNull();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(team.session()?.token).toBe('tok-B');
    expect(session.userId()).toBe(B);
  };
  const lateResponses: Array<[string, (req: ReturnType<HttpTestingController['expectOne']>) => void]> = [
    ['succès 200', req => req.flush(dataA)],
    ['401', req => req.flush({ message: 'Session absente ou expirée : reconnectez-vous pour consulter votre profil.' }, { status: 401, statusText: 'Unauthorized' })],
    ['403', req => req.flush({ message: 'Profil professionnel réservé au compte concerné.' }, { status: 403, statusText: 'Forbidden' })],
    ['erreur serveur 500', req => req.flush({ message: 'Erreur serveur' }, { status: 500, statusText: 'Server Error' })],
  ];
  for (const [label, respond] of lateResponses) {
    it(`changement de compte : ${label} tardif de A ignoré (écran de B inchangé, ni déconnexion, ni photos, services, ni nouvelle tentative)`, () => {
      const reqA = http.expectOne(isMe);
      expect(reqA.request.headers.get('X-Team-Token')).toBe('tok-A');
      switchToB();
      respond(reqA);
      fixture.detectChanges();
      http.expectNone(anyGet);
      expectScreenOfBUntouched();
      expect(component.isLoading()).toBeFalse();
    });
  }

  it('changement de compte : B lance son chargement, la réponse tardive de A arrive avant celle de B, seul B est affiché', () => {
    const reqA = http.expectOne(isMe);
    switchToB();
    component.loadProfile();
    const reqB = http.expectOne(isMe);
    expect(reqB.request.headers.get('X-Team-Token')).toBe('tok-B');
    reqA.flush(dataA);
    fixture.detectChanges();
    http.expectNone(anyGet);
    expect(component.profile()).toBeNull();
    expect(component.isLoading()).toBeTrue();
    reqB.flush(dataB);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/barbers/${B}/photos`)).flush([]);
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/barbers/${B}/services`)).flush([]);
    fixture.detectChanges();
    expect(component.profile()?.name).toBe('Compte B');
    expect(component.profileForm.value.email).toBe('b@x.test');
    expect(component.isLoading()).toBeFalse();
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('changement de compte : B affiché, puis 403 tardif de A, aucun changement', () => {
    const reqA = http.expectOne(isMe);
    switchToB();
    component.loadProfile();
    const reqB = http.expectOne(isMe);
    reqB.flush(dataB);
    http.match(r => r.method === 'GET' && /\/barbers\/99\/(photos|services)$/.test(r.url)).forEach(r => r.flush([]));
    reqA.flush({ message: 'Profil professionnel réservé au compte concerné.' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    http.expectNone(anyGet);
    expect(component.profile()?.name).toBe('Compte B');
    expect(component.profileForm.value.email).toBe('b@x.test');
    expect(component.errorMessage()).toBe('');
    expect(component.isLoading()).toBeFalse();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
