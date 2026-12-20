import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { TeamComponent } from './team.component';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';

/*
 * Employé rattaché : section « Commandes à domicile personnelles à clôturer ».
 * CONFIRMED -> Démarrer / Annuler (avec confirmation) ; IN_PROGRESS -> Terminer.
 * Jeton domicile (Bearer) uniquement, jamais X-Team-Token ; aucune action d'offre.
 */
describe('TeamComponent – commandes à domicile personnelles de l’employé rattaché', () => {
  const ACCOUNT_ID = 42;
  const HOME_TOKEN = 'h'.repeat(43);
  const EMPLOYEE = { establishmentId: 3, name: 'Centre Atlas', activity: 'SPA', director: false, myMemberId: 5,
    members: [{ id: 5, name: 'Sara', specialty: 'Soins', active: true, linked: true, barberId: ACCOUNT_ID, manageSchedule: true, manageBookings: false, manageServices: false, version: 0 }] };
  const DIRECTOR = { ...EMPLOYEE, director: true, members: [] };
  const RECONNECT = 'Pour voir d’éventuelles anciennes commandes à domicile à clôturer, reconnectez-vous.';
  const TRUNCATED = 'Certaines anciennes commandes ne sont peut-être pas affichées.';

  let http: HttpTestingController;
  let router: Router;
  let fixture: ComponentFixture<TeamComponent>;
  let component: TeamComponent;

  const order = (id: number, status: string) => ({
    id, clientId: 900 + id, clientName: 'Nadia', serviceDescription: 'Coupe à domicile', proposedPrice: 120, agreedPrice: 150,
    address: '12 rue des Roses, Rabat', latitude: 34.02, longitude: -6.83, note: 'Interphone 3', requestedStartAt: '2026-12-22T14:00:00Z',
    status, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z'
  });
  const page = (content: object[], number = 0, totalPages = 1) => ({ content, totalElements: content.length, totalPages, number });
  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  const el = (): HTMLElement => fixture.nativeElement;
  const section = (): HTMLElement | null => el().querySelector('.personal-home-orders');
  const cards = (): HTMLElement[] => Array.from(section()?.querySelectorAll<HTMLElement>('.home-order') ?? []);
  const cardButtons = (i: number): HTMLButtonElement[] => Array.from(cards()[i]?.querySelectorAll<HTMLButtonElement>('button') ?? []);
  const cardLabels = (i: number): string[] => cardButtons(i).map(b => b.textContent!.trim());
  const isMine = (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith('/barber/home-orders/mine');
  const isAction = (r: { method: string; url: string }) => r.method === 'PUT' && /\/home-orders\/\d+\/(start|complete|cancel)$/.test(r.url);
  const render = async () => { await settle(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  // Texte informatif neutre : jamais d'alerte rouge pour une simple absence de jeton domicile.
  const expectReconnect = () => {
    expect(section()!.querySelector('.home-reconnect')?.textContent).toContain(RECONNECT);
    expect(section()!.querySelector('[role="alert"]')).toBeNull();
    expect(Array.from(section()!.querySelectorAll('button')).map(b => b.textContent!.trim())).toEqual(['Se reconnecter']);
  };
  const expectHomeAuth = (r: TestRequest) => {
    expect(r.request.headers.get('Authorization')).toBe('Bearer ' + HOME_TOKEN);
    expect(r.request.headers.has('X-Team-Token')).toBeFalse();
  };

  async function open(context: object, home?: object[] | { status: number; body: object }): Promise<void> {
    fixture = TestBed.createComponent(TeamComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/team/me')).flush(context);
    await settle();
    http.expectOne(r => r.url.endsWith('/team/bookings')).flush([]);
    await settle();
    if ((context as { director: boolean }).director) {
      http.expectOne(r => r.url.endsWith('/team/join-requests')).flush([]);
      await settle();
    } else {
      // L'intercepteur ajoute bien X-Team-Token aux autres routes de l'API : l'exclusion ci-dessous est réelle.
      const personal = http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/bookings/barber/${ACCOUNT_ID}`));
      expect(personal.request.headers.get('X-Team-Token')).toBe('team-token');
      personal.flush([]);
    }
    if (home !== undefined) {
      const request = http.expectOne(isMine);
      expectHomeAuth(request);
      expect(request.request.params.get('page')).toBe('0');
      expect(request.request.params.get('size')).toBe('20');
      if (Array.isArray(home)) request.flush(page(home));
      else request.flush(home.body, { status: home.status, statusText: 'Error' });
    }
    await render();
  }

  beforeEach(() => {
    localStorage.setItem('auth_user', JSON.stringify({ id: ACCOUNT_ID, name: 'Sara', role: 'BARBER' }));
    localStorage.setItem('app_lang', 'fr');
    sessionStorage.setItem('cutcut_team_session', JSON.stringify({
      token: 'team-token', userId: ACCOUNT_ID, expiresAt: new Date(Date.now() + 3_600_000).toISOString(), hasTeam: true
    }));
    sessionStorage.setItem('cutcut_home_session', JSON.stringify({ owner: ACCOUNT_ID, role: 'BARBER', token: HOME_TOKEN, expiresAt: Date.now() + 3_600_000 }));
    TestBed.configureTestingModule({
      imports: [TeamComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  afterEach(() => {
    http.match(r => r.url.endsWith('/team/auth/logout') || r.url.endsWith('/home-service/auth/logout')).forEach(r => r.flush({}));
    http.verify();
    sessionStorage.removeItem('cutcut_team_session');
    sessionStorage.removeItem('cutcut_home_session');
    localStorage.removeItem('auth_user');
  });

  it('directeur : aucun appel domicile et section absente', async () => {
    await open(DIRECTOR);
    http.expectNone(isMine);
    expect(section()).toBeNull();
  });

  it('employé : GET mine (Bearer domicile), seules CONFIRMED et IN_PROGRESS, boutons par statut, aucune action d’offre', async () => {
    await open(EMPLOYEE, [order(1, 'CONFIRMED'), order(2, 'IN_PROGRESS'), order(3, 'COMPLETED'), order(4, 'CANCELLED_BY_BARBER'), order(5, 'OPEN')]);
    expect(section()!.textContent).toContain('Commandes à domicile personnelles à clôturer');
    expect(cards().length).toBe(2);
    expect(cardLabels(0)).toEqual(['Démarrer', 'Annuler']);
    expect(cardLabels(1)).toEqual(['Terminer']);
    const all = Array.from(section()!.querySelectorAll('button')).map(b => b.textContent!.trim());
    expect(all.some(l => /offre|propos|disponible|accepter/i.test(l))).toBeFalse();
    expect(cards()[0].textContent).toContain('Coupe à domicile');
    expect(cards()[0].textContent).toContain('Nadia');
    expect(cards()[0].textContent).toContain('150 DH');
    expect(cards()[0].textContent).toContain('12 rue des Roses, Rabat');
    expect(cards()[0].textContent).not.toContain('#1');
    expect(cards()[0].textContent).not.toContain('901');
    expect(section()!.querySelector('.count-chip')?.textContent?.trim()).toBe('2');
  });

  it('employé sans commande à clôturer : section absente', async () => {
    await open(EMPLOYEE, [order(3, 'COMPLETED')]);
    expect(section()).toBeNull();
    expect(el().querySelector('.metrics')).toBeTruthy();
  });

  it('Démarrer : un seul PUT malgré le double clic, bouton désactivé, puis rechargement et confirmation role=status', async () => {
    await open(EMPLOYEE, [order(1, 'CONFIRMED')]);
    cardButtons(0)[0].click();
    cardButtons(0)[0].click();
    fixture.detectChanges();
    const start = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/home-orders/1/start'));
    expectHomeAuth(start);
    expect(cardButtons(0).every(b => b.disabled)).toBeTrue();
    start.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    const reload = http.expectOne(isMine);
    expectHomeAuth(reload);
    reload.flush(page([order(1, 'IN_PROGRESS')]));
    await render();
    expect(section()!.querySelector('[role="status"]')!.textContent).toContain('Commande démarrée.');
    expect(cardLabels(0)).toEqual(['Terminer']);
    expect(cardButtons(0).every(b => !b.disabled)).toBeTrue();
  });

  it('Terminer : PUT complete puis rechargement', async () => {
    await open(EMPLOYEE, [order(2, 'IN_PROGRESS')]);
    cardButtons(0)[0].click();
    const complete = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/home-orders/2/complete'));
    expectHomeAuth(complete);
    complete.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http.expectOne(isMine).flush(page([order(2, 'COMPLETED')]));
    await render();
    expect(cards().length).toBe(0);
    expect(section()!.querySelector('[role="status"]')!.textContent).toContain('Commande terminée.');
  });

  it('Annuler : confirmation obligatoire avant le PUT cancel', async () => {
    await open(EMPLOYEE, [order(1, 'CONFIRMED')]);
    cardButtons(0)[1].click();
    fixture.detectChanges();
    http.expectNone(isAction);
    expect(cards()[0].textContent).toContain('Annuler cette commande à domicile ?');
    expect(cardLabels(0)).toEqual(['Confirmer l’annulation', 'Garder la commande']);
    cardButtons(0)[1].click();
    fixture.detectChanges();
    http.expectNone(isAction);
    expect(cardLabels(0)).toEqual(['Démarrer', 'Annuler']);
    cardButtons(0)[1].click();
    fixture.detectChanges();
    cardButtons(0)[0].click();
    const cancel = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/home-orders/1/cancel'));
    expectHomeAuth(cancel);
    cancel.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http.expectOne(isMine).flush(page([]));
    await render();
    expect(cards().length).toBe(0);
    expect(section()!.querySelector('[role="status"]')!.textContent).toContain('Commande annulée.');
  });

  it('409 : message du serveur près de l’action, sans déconnexion ni rechargement', async () => {
    const CONFLICT = 'Cette commande ne peut plus être démarrée.';
    await open(EMPLOYEE, [order(1, 'CONFIRMED'), order(2, 'IN_PROGRESS')]);
    cardButtons(0)[0].click();
    http.expectOne(r => r.url.endsWith('/home-orders/1/start')).flush({ message: CONFLICT }, { status: 409, statusText: 'Conflict' });
    await render();
    expect(cards()[0].querySelector('[role="alert"]')?.textContent?.trim()).toBe(CONFLICT);
    expect(cards()[1].querySelector('[role="alert"]')).toBeNull();
    http.expectNone(isMine);
    expect(router.navigate).not.toHaveBeenCalledWith(['/login'], jasmine.anything());
    expect(localStorage.getItem('auth_user')).not.toBeNull();
    expect(cardButtons(0).every(b => !b.disabled)).toBeTrue();
  });

  it('401 sur une action : message de reconnexion, jeton domicile effacé, aucune relance ni redirection automatique', async () => {
    await open(EMPLOYEE, [order(1, 'CONFIRMED')]);
    cardButtons(0)[0].click();
    http.expectOne(r => r.url.endsWith('/home-orders/1/start')).flush({}, { status: 401, statusText: 'Unauthorized' });
    await render();
    expectReconnect();
    expect(sessionStorage.getItem('cutcut_home_session')).toBeNull();
    expect(router.navigate).not.toHaveBeenCalledWith(['/login'], jasmine.anything());
    await component.loadHomeOrders();
    http.expectNone(isMine);
    expect(cards().length).toBe(0);
  });

  it('401 au chargement : message de reconnexion, un seul appel', async () => {
    await open(EMPLOYEE, { status: 401, body: {} });
    expectReconnect();
    await component.loadHomeOrders();
    http.expectNone(isMine);
  });

  it('sans jeton domicile : message de reconnexion et aucun appel', async () => {
    sessionStorage.removeItem('cutcut_home_session');
    await open(EMPLOYEE);
    http.expectNone(isMine);
    expectReconnect();
  });

  it('deux pages : page=0 puis page=1, la commande à clôturer de la page 2 est affichée', async () => {
    await open(EMPLOYEE);
    const first = http.expectOne(isMine);
    expectHomeAuth(first);
    expect(first.request.params.get('page')).toBe('0');
    first.flush(page([order(10, 'COMPLETED'), order(11, 'CANCELLED_BY_CLIENT')], 0, 2));
    await settle();
    const second = http.expectOne(isMine);
    expectHomeAuth(second);
    expect(second.request.params.get('page')).toBe('1');
    expect(second.request.params.get('size')).toBe('20');
    second.flush(page([order(3, 'IN_PROGRESS')], 1, 2));
    await render();
    http.expectNone(isMine);
    expect(cards().length).toBe(1);
    expect(cardLabels(0)).toEqual(['Terminer']);
    expect(section()!.querySelector('.home-truncated')).toBeNull();
  });

  it('borne de 10 pages atteinte : avertissement neutre, aucune 11e lecture', async () => {
    await open(EMPLOYEE);
    for (let n = 0; n < 10; n++) {
      const request = http.expectOne(isMine);
      expect(request.request.params.get('page')).toBe(String(n));
      request.flush(page(n === 9 ? [order(1, 'CONFIRMED')] : [order(100 + n, 'COMPLETED')], n, 15));
      await settle();
    }
    await render();
    http.expectNone(isMine);
    expect(cards().length).toBe(1);
    const warning = section()!.querySelector('.home-truncated');
    expect(warning?.textContent?.trim()).toBe(TRUNCATED);
    expect(warning?.getAttribute('role')).toBeNull();
  });

  it('erreur sur la page 2 : chargement arrêté, message d’échec', async () => {
    await open(EMPLOYEE);
    http.expectOne(isMine).flush(page([order(1, 'CONFIRMED')], 0, 3));
    await settle();
    http.expectOne(isMine).flush({ message: 'boom' }, { status: 500, statusText: 'Error' });
    await render();
    http.expectNone(isMine);
    expect(cards().length).toBe(0);
    expect(section()!.querySelector('[role="alert"]')!.textContent).toContain('n’ont pas pu être chargées');
  });

  it('échec du chargement : message discret et bouton Réessayer', async () => {
    await open(EMPLOYEE, { status: 500, body: { message: 'boom' } });
    expect(section()!.querySelector('[role="alert"]')!.textContent).toContain('n’ont pas pu être chargées');
    expect(section()!.textContent).not.toContain('boom');
    expect(el().querySelector('.metrics')).toBeTruthy();
  });
});
