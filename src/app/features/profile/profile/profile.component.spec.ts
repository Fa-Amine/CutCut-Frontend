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
import { ProfileComponent } from './profile.component';

/*
 * Modification du profil client (PUT /clients/{id}, session équipe du propriétaire).
 * 401 -> déconnexion et reconnexion avec retour /profile, sans renvoi ; 403 -> « Accès refusé. » sans déconnexion ;
 * 400 -> formulaire conservé, message près du bouton ; réponse tardive d'un ancien compte ignorée ; un seul PUT.
 */
describe('ProfileComponent – modification du profil client', () => {
  const ID = 11;
  const future = () => new Date(Date.now() + 3_600_000).toISOString();
  const isGet = (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith(`/clients/${ID}`);
  const isPut = (r: { method: string; url: string }) => r.method === 'PUT' && r.url.endsWith(`/clients/${ID}`);
  const anyPut = (r: { method: string }) => r.method === 'PUT';
  const original = { id: ID, name: 'Client Test', email: 'client@x.test', phone: '0600000000', role: 'CLIENT' as const };

  let fixture: ComponentFixture<ProfileComponent>;
  let component: ProfileComponent;
  let http: HttpTestingController;
  let router: Router;
  let session: SessionService;
  let team: TeamService;
  let auth: AuthService;

  const el = (): HTMLElement => fixture.nativeElement;
  const feedback = () => el().querySelector('#profile-save-feedback');
  const nameInput = () => el().querySelector<HTMLInputElement>('input[formcontrolname="name"]');

  function create(): void {
    fixture = TestBed.createComponent(ProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(isGet).flush(original);
    fixture.detectChanges();
  }

  function editAndSave(name = 'Nouveau Nom'): void {
    component.startEdit();
    fixture.detectChanges();
    component.profileForm.patchValue({ name });
    component.saveProfile();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideNoopAnimations()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    session = TestBed.inject(SessionService);
    team = TestBed.inject(TeamService);
    auth = TestBed.inject(AuthService);
    session.setSession({ id: ID, name: 'Client Test', email: 'client@x.test', phone: '', role: 'CLIENT' } as any);
    team.session.set({ token: 'tok-A', userId: ID, expiresAt: future(), hasTeam: false });
    spyOn(auth, 'logout').and.callFake(() => { team.session.set(null); session.clearSession(); });
    spyOn(router, 'navigate').and.resolveTo(true);
    create();
  });

  afterEach(() => {
    http.verify();
    session.clearSession();
    team.session.set(null);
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
    expect(component.saveError()).toBe('');
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('double clic : un seul PUT, bouton désactivé pendant l’envoi', () => {
    editAndSave();
    component.saveProfile();
    fixture.detectChanges();
    const buttons = Array.from(el().querySelectorAll<HTMLButtonElement>('.profile-actions button'));
    expect(buttons[0].disabled).toBeTrue();
    http.expectOne(isPut).flush(original);
  });

  it('401 : déconnexion, reconnexion vers /login?redirect=/profile, un seul PUT et aucun renvoi', () => {
    editAndSave();
    http.expectOne(isPut).flush({ message: 'Session absente ou expirée' }, { status: 401, statusText: 'Unauthorized' });
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/profile' } });
    expect(component.saveError()).toBe(PROFILE_SESSION_EXPIRED);
    // Nouvelle tentative sans session : aucun envoi, aucune nouvelle navigation (pas de boucle).
    component.saveProfile();
    http.expectNone(anyPut);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('session équipe absente ou expirée : reconnexion directe, aucun PUT', () => {
    team.session.set({ token: 'tok-A', userId: ID, expiresAt: new Date(Date.now() - 1000).toISOString(), hasTeam: false });
    editAndSave();
    http.expectNone(anyPut);
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/profile' } });
  });

  it('jeton d’un autre compte : traité comme une session absente, aucun PUT', () => {
    team.session.set({ token: 'tok-X', userId: ID + 1, expiresAt: future(), hasTeam: false });
    editAndSave();
    http.expectNone(anyPut);
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });

  it('retour après connexion : l’écran se recharge sans renvoyer la modification', () => {
    editAndSave();
    http.expectOne(isPut).flush(null, { status: 401, statusText: 'Unauthorized' });
    // Reconnexion du même compte puis ouverture de /profile : un GET, aucun PUT.
    session.setSession({ id: ID, name: 'Client Test', email: 'client@x.test', phone: '', role: 'CLIENT' } as any);
    team.session.set({ token: 'tok-A2', userId: ID, expiresAt: future(), hasTeam: false });
    create();
    http.expectNone(anyPut);
    expect(component.isEditMode()).toBeFalse();
    expect(component.profileForm.value.name).toBe(original.name);
  });

  it('403 : « Accès refusé. » près du bouton, sans déconnexion, formulaire conservé', () => {
    editAndSave('Saisie conservée');
    http.expectOne(isPut).flush({ message: 'Vous ne pouvez modifier que votre propre profil.' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(feedback()?.textContent?.trim()).toBe('Accès refusé.');
    expect(feedback()?.getAttribute('role')).toBe('alert');
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.isEditMode()).toBeTrue();
    expect(nameInput()?.value).toBe('Saisie conservée');
  });

  it('400 : formulaire toujours visible avec les valeurs, message du serveur près du bouton', () => {
    editAndSave('Saisie conservée');
    http.expectOne(isPut).flush({ message: 'Email already in use' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(component.errorMessage()).toBe('');
    expect(el().querySelector('p-card')).not.toBeNull();
    expect(nameInput()?.value).toBe('Saisie conservée');
    expect(feedback()?.textContent?.trim()).toBe('Email already in use');
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('changement de compte pendant la requête : 401 tardif ignoré, nouveau compte conservé', () => {
    editAndSave();
    session.setSession({ id: 99, name: 'Autre', email: 'b@x.test', phone: '', role: 'CLIENT' } as any);
    team.session.set({ token: 'tok-B', userId: 99, expiresAt: future(), hasTeam: false });
    http.expectOne(isPut).flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.saveError()).toBe('');
    expect(team.session()?.token).toBe('tok-B');
  });

  it('changement de compte pendant la requête : succès tardif ignoré, aucune écriture locale', () => {
    editAndSave();
    team.session.set({ token: 'tok-B', userId: 99, expiresAt: future(), hasTeam: false });
    session.setSession({ id: 99, name: 'Autre', email: 'b@x.test', phone: '', role: 'CLIENT' } as any);
    http.expectOne(isPut).flush({ ...original, name: 'Nouveau Nom' });
    fixture.detectChanges();
    expect(component.profile()?.name).toBe(original.name);
    expect(component.successMessage()).toBe('');
    expect(component.isSaving()).toBeFalse();
  });
});
