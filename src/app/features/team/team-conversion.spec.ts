import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { TimeoutError, throwError } from 'rxjs';
import { TeamComponent } from './team.component';
import { TeamService } from '../../core/services/team.service';
import { ProfessionalAccessService } from '../../core/services/professional-access.service';
import { AuthService } from '../../core/services/auth.service';

describe('TeamComponent – conversion indépendant → centre', () => {
  const CONFIRMATION = 'Votre compte passera en espace centre. Le retour à l\'espace indépendant n\'est pas disponible actuellement.';
  const BLOCKED = 'Votre centre ne peut pas encore être créé : terminez d\'abord vos réservations à traiter. Aucune opération n\'a été annulée.';
  const ALREADY = 'Ce compte est déjà associé à un établissement.';
  const NOT_FOUND = 'La création du centre n\'a pas pu être confirmée. Aucun centre n\'a été trouvé : vous pouvez réessayer.';
  const UNVERIFIED = 'Le résultat n\'a pas pu être vérifié. Réessayez dans un instant.';
  const CONTEXT = { establishmentId: 3, name: 'Centre Atlas', activity: 'SPA', director: true, members: [], myMemberId: 1 };

  let http: HttpTestingController;
  let router: Router;
  let access: ProfessionalAccessService;
  let fixture: ComponentFixture<TeamComponent>;
  let component: TeamComponent;

  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  const isPost = (r: { method: string; url: string }) => r.method === 'POST' && r.url.endsWith('/team/establishments');
  const isMe = (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith('/team/me');
  const expectPost = (): TestRequest => http.expectOne(isPost);
  const element = (): HTMLElement => fixture.nativeElement;
  const submitButton = (): HTMLButtonElement =>
    element().querySelector<HTMLButtonElement>('.setup-grid form button[type="submit"]')!;
  const checkbox = (): HTMLInputElement => element().querySelector<HTMLInputElement>('input[name="confirmConversion"]')!;

  async function openSetup(): Promise<void> {
    fixture = TestBed.createComponent(TeamComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(isMe).flush({ message: 'introuvable' }, { status: 404, statusText: 'Not Found' });
    await settle();
    http.expectOne(r => r.url.endsWith('/team/join-requests/me')).flush(null);
    await settle();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    component.establishmentName = 'Centre Atlas';
  }

  function confirm(): void {
    component.confirmConversion = true;
    fixture.detectChanges();
  }

  beforeEach(() => {
    sessionStorage.setItem('cutcut_team_session', JSON.stringify({
      token: 'team-token', userId: 7, expiresAt: new Date(Date.now() + 3_600_000).toISOString(), hasTeam: false
    }));
    TestBed.configureTestingModule({
      imports: [TeamComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    access = TestBed.inject(ProfessionalAccessService);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(access, 'invalidate').and.callThrough();
  });

  afterEach(() => {
    http.match(r => r.url.endsWith('/team/auth/logout')).forEach(r => r.flush({}));
    http.verify();
    sessionStorage.removeItem('cutcut_team_session');
  });

  it('affiche le texte exact de confirmation et n’envoie aucun POST sans confirmation', async () => {
    await openSetup();
    expect(checkbox()).toBeTruthy();
    expect(checkbox().closest('label')!.textContent!.trim()).toBe(CONFIRMATION);
    expect(submitButton().disabled).toBeTrue();
    await component.create();
    http.expectNone(isPost);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    checkbox().click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.confirmConversion).toBeTrue();
    expect(submitButton().disabled).toBeFalse();
  });

  it('double clic : un seul POST et bouton désactivé pendant l’envoi', async () => {
    await openSetup();
    confirm();
    const first = component.create();
    const second = component.create();
    fixture.detectChanges();
    expect(submitButton().disabled).toBeTrue();
    submitButton().click();
    const post = expectPost();
    expect(post.request.body).toEqual({ name: 'Centre Atlas', activity: 'COIFFURE' });
    expect(post.request.headers.get('X-Team-Token')).toBe('team-token');
    post.flush(CONTEXT);
    await Promise.all([first, second]);
    http.expectNone(isPost);
  });

  it('200 : invalide le cache de classification puis navigue vers /establishment/dashboard', async () => {
    await openSetup();
    const order: string[] = [];
    (access.invalidate as jasmine.Spy).and.callFake(() => { order.push('invalidate'); });
    (router.navigateByUrl as jasmine.Spy).and.callFake(async () => { order.push('navigate'); return true; });
    confirm();
    const pending = component.create();
    expectPost().flush(CONTEXT);
    await pending;
    expect(access.invalidate).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/establishment/dashboard', { replaceUrl: true });
    expect(order).toEqual(['invalidate', 'navigate']);
    http.expectNone(isMe);
  });

  function trackReconnect(): string[] {
    const order: string[] = [];
    spyOn(TestBed.inject(AuthService), 'logout').and.callFake(() => { order.push('logout'); });
    (router.navigate as jasmine.Spy).and.callFake(async () => { order.push('navigate'); return true; });
    return order;
  }

  it('401 : déconnexion locale puis connexion /login?redirect=/establishment/setup, sans nouvel envoi', async () => {
    await openSetup();
    const order = trackReconnect();
    confirm();
    const pending = component.create();
    expectPost().flush({ message: 'Session expirée' }, { status: 401, statusText: 'Unauthorized' });
    await pending;
    expect(order).toEqual(['logout', 'navigate']);
    expect(TestBed.inject(TeamService).session()).toBeNull();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/establishment/setup' } });
    expect(access.invalidate).not.toHaveBeenCalled();
    http.expectNone(isPost);
    http.expectNone(isMe);
  });

  it('401 pendant la vérification GET /team/me : même reconnexion, aucun POST', async () => {
    await openSetup();
    const order = trackReconnect();
    confirm();
    const pending = component.create();
    expectPost().flush({ message: 'Indisponible' }, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    http.expectOne(isMe).flush({ message: 'Session expirée' }, { status: 401, statusText: 'Unauthorized' });
    await pending;
    expect(order).toEqual(['logout', 'navigate']);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/establishment/setup' } });
    http.expectNone(isPost);
  });

  it('panneau « Connectez-vous » sans session équipe : le bouton « Se reconnecter » suit le même chemin', async () => {
    TestBed.inject(TeamService).clear();
    fixture = TestBed.createComponent(TeamComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    const order = trackReconnect();
    const button = Array.from(element().querySelectorAll<HTMLButtonElement>('.auth-panel button'))
      .find(b => b.textContent!.trim() === 'Se reconnecter')!;
    expect(button).toBeTruthy();
    expect(button.classList).toContain('primary');
    button.click();
    await settle();
    expect(order).toEqual(['logout', 'navigate']);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/establishment/setup' } });
    http.expectNone(isPost);
    http.expectNone(isMe);
  });

  it('403 : affiche le message serveur', async () => {
    await openSetup();
    confirm();
    const pending = component.create();
    expectPost().flush({ message: 'Action non autorisée.' }, { status: 403, statusText: 'Forbidden' });
    await pending;
    expect(component.createError).toBe('Action non autorisée.');
    http.expectNone(isMe);
  });

  it('409 blocage : message serveur affiché près du bouton, sans vérification', async () => {
    await openSetup();
    confirm();
    const pending = component.create();
    expectPost().flush({ message: BLOCKED }, { status: 409, statusText: 'Conflict' });
    await pending;
    fixture.detectChanges();
    http.expectNone(isMe);
    const alert = element().querySelector('form .create-error[role="alert"]');
    expect(alert?.textContent?.trim()).toBe(BLOCKED);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBeFalse();
  });

  it('409 blocage : le message reçoit le focus et défile au centre (auto si réduction des animations), un seul POST', async () => {
    await openSetup();
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const focus = spyOn(HTMLElement.prototype, 'focus').and.callThrough();
    const scroll = spyOn(HTMLElement.prototype, 'scrollIntoView');
    confirm();
    const pending = component.create();
    expectPost().flush({ message: BLOCKED }, { status: 409, statusText: 'Conflict' });
    await pending;
    fixture.detectChanges();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const alert = element().querySelector<HTMLElement>('form .create-error[role="alert"]')!;
    expect(alert.getAttribute('tabindex')).toBe('-1');
    expect(alert.textContent?.trim()).toBe(BLOCKED);
    expect(focus.calls.all().some(call => call.object === alert && call.args[0]?.preventScroll === true)).toBeTrue();
    expect(scroll).toHaveBeenCalledOnceWith({ behavior: 'auto', block: 'center' });
    expect(scroll.calls.mostRecent().object).toBe(alert);
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    http.expectNone(isPost);
    http.expectNone(isMe);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('409 « déjà associé » : vérifie GET /team/me puis navigue si directeur', async () => {
    await openSetup();
    confirm();
    const pending = component.create();
    expectPost().flush({ message: ALREADY }, { status: 409, statusText: 'Conflict' });
    await settle();
    http.expectOne(isMe).flush(CONTEXT);
    await pending;
    expect(access.invalidate).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/establishment/dashboard', { replaceUrl: true });
    http.expectNone(isPost);
  });

  it('409 « déjà associé » sans centre directeur : affiche le message serveur', async () => {
    await openSetup();
    confirm();
    const pending = component.create();
    expectPost().flush({ message: ALREADY }, { status: 409, statusText: 'Conflict' });
    await settle();
    http.expectOne(isMe).flush({ ...CONTEXT, director: false });
    await pending;
    expect(component.createError).toBe(ALREADY);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('statut 0 : vérifie le centre et traite director:true comme une réussite, sans second POST', async () => {
    await openSetup();
    confirm();
    const pending = component.create();
    expectPost().error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    await settle();
    http.expectOne(isMe).flush(CONTEXT);
    await pending;
    expect(access.invalidate).toHaveBeenCalledTimes(1);
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/establishment/dashboard', { replaceUrl: true });
    http.expectNone(isPost);
  });

  it('503 puis 404 sur la vérification : message « aucun centre trouvé », confirmation à redonner, aucun POST automatique', async () => {
    await openSetup();
    confirm();
    const pending = component.create();
    expectPost().flush({ message: 'Indisponible' }, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    http.expectOne(isMe).flush({ message: 'introuvable' }, { status: 404, statusText: 'Not Found' });
    await pending;
    fixture.detectChanges();
    expect(component.createError).toBe(NOT_FOUND);
    expect(element().querySelector('form .create-error[role="alert"]')?.textContent?.trim()).toBe(NOT_FOUND);
    expect(component.confirmConversion).toBeFalse();
    expect(submitButton().disabled).toBeTrue();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    await settle();
    http.expectNone(isPost);
  });

  it('délai dépassé puis vérification en erreur : message « non vérifié », aucune relance', async () => {
    await openSetup();
    const team = TestBed.inject(TeamService);
    spyOn(team, 'createEstablishment').and.returnValue(throwError(() => new TimeoutError()));
    confirm();
    const pending = component.create();
    await settle();
    http.expectOne(isMe).flush({ message: 'Erreur' }, { status: 500, statusText: 'Server Error' });
    await pending;
    expect(team.createEstablishment).toHaveBeenCalledTimes(1);
    expect(component.createError).toBe(UNVERIFIED);
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    await settle();
    http.expectNone(isPost);
    http.expectNone(isMe);
  });
});
