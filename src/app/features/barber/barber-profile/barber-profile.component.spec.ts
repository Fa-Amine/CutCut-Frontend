import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AuthService } from '../../../core/services/auth.service';
import { SessionService } from '../../../core/services/session.service';
import { TeamService } from '../../../core/services/team.service';
import { authInterceptor } from '../../../core/interceptors/auth.interceptor';
import { PROFILE_SESSION_EXPIRED } from '../../../core/services/profile.service';
import { BarberProfileComponent } from './barber-profile.component';

/*
 * Modification du profil indépendant (PUT /barbers/{id}, session équipe du propriétaire).
 * 401 -> déconnexion et reconnexion avec retour /barber/profile, sans renvoi ; 403 -> « Accès refusé. » ;
 * 400 -> formulaire conservé ; réponse tardive d'un ancien compte ignorée ; un seul PUT.
 */
describe('BarberProfileComponent – modification du profil indépendant', () => {
  const ID = 21;
  const future = () => new Date(Date.now() + 3_600_000).toISOString();
  const isPut = (r: { method: string; url: string }) => r.method === 'PUT' && r.url.endsWith(`/barbers/${ID}`);
  const anyPut = (r: { method: string }) => r.method === 'PUT';
  const original = { id: ID, name: 'Pro Test', email: 'pro@x.test', phone: '0611111111', shopName: 'Salon', price: 50, role: 'BARBER' as const };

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
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/barbers/${ID}`)).flush(original);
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
