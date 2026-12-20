import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { TeamComponent } from './team.component';
import { ProfessionalBooking } from '../../core/models/booking.models';

/*
 * Employé rattaché à un centre : section « Réservations personnelles à traiter ».
 * PENDING -> Refuser seulement ; CONFIRMED -> Terminer / Annuler ; jamais Accepter.
 */
describe('TeamComponent – réservations personnelles de l’employé rattaché', () => {
  const ACCOUNT_ID = 42;
  const EMPLOYEE = { establishmentId: 3, name: 'Centre Atlas', activity: 'SPA', director: false, myMemberId: 5,
    members: [{ id: 5, name: 'Sara', specialty: 'Soins', active: true, linked: true, barberId: ACCOUNT_ID, manageSchedule: true, manageBookings: false, manageServices: false, version: 0 }] };
  const DIRECTOR = { ...EMPLOYEE, director: true, members: [] };
  const PENDING_JOIN = 'Pendant votre rattachement à un centre, vous ne pouvez plus accepter de réservation personnelle. Vous pouvez la refuser.';
  const CANCEL_TOO_LATE = 'Annulation impossible : le délai de 10 minutes après confirmation est dépassé.';
  const INTRO = 'Vous êtes rattaché à un centre : vous pouvez seulement clôturer vos anciennes réservations personnelles. Aucune nouvelle réservation personnelle n’est possible.';

  let http: HttpTestingController;
  let router: Router;
  let fixture: ComponentFixture<TeamComponent>;
  let component: TeamComponent;

  const booking = (id: number, status: string, client: { id: number; name: string; phone: string } | null = { id: 9, name: 'Nadia', phone: '0600000000' }): ProfessionalBooking => ({
    id, status: status as ProfessionalBooking['status'], createdAt: '2026-12-01T10:00:00', confirmedAt: status === 'CONFIRMED' ? '2026-12-01T10:05:00' : null,
    servicePrice: 150, commissionAmount: 15, slot: { id: 100 + id, startTime: '2026-12-22T14:00:00', endTime: '2026-12-22T15:00:00' } as ProfessionalBooking['slot'],
    services: [{ id: 1, name: 'Soin visage', price: 150 }] as ProfessionalBooking['services'], client: client as ProfessionalBooking['client']
  });
  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));
  const el = (): HTMLElement => fixture.nativeElement;
  const section = (): HTMLElement | null => el().querySelector('.personal-bookings');
  const buttons = (): HTMLButtonElement[] => Array.from(section()?.querySelectorAll<HTMLButtonElement>('button') ?? []);
  const labels = (): string[] => buttons().map(b => b.textContent!.trim());
  const isPersonal = (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith(`/bookings/barber/${ACCOUNT_ID}`);
  const render = async () => { await settle(); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };

  async function open(context: object, personal?: ProfessionalBooking[] | { status: number; body: object }): Promise<void> {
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
    }
    if (personal !== undefined) {
      const request = http.expectOne(isPersonal);
      if (Array.isArray(personal)) request.flush(personal);
      else request.flush(personal.body, { status: personal.status, statusText: 'Error' });
    }
    await render();
  }

  beforeEach(() => {
    localStorage.setItem('auth_user', JSON.stringify({ id: ACCOUNT_ID, name: 'Sara', role: 'BARBER' }));
    localStorage.setItem('app_lang', 'fr');
    sessionStorage.setItem('cutcut_team_session', JSON.stringify({
      token: 'team-token', userId: ACCOUNT_ID, expiresAt: new Date(Date.now() + 3_600_000).toISOString(), hasTeam: true
    }));
    TestBed.configureTestingModule({
      imports: [TeamComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  afterEach(() => {
    http.match(r => r.url.endsWith('/team/auth/logout')).forEach(r => r.flush({}));
    http.verify();
    sessionStorage.removeItem('cutcut_team_session');
    localStorage.removeItem('auth_user');
  });

  it('directeur : section absente et aucune lecture des réservations personnelles', async () => {
    await open(DIRECTOR);
    http.expectNone(isPersonal);
    expect(section()).toBeNull();
  });

  it('employé sans réservation PENDING ou CONFIRMED : section absente', async () => {
    await open(EMPLOYEE, [booking(1, 'COMPLETED'), booking(2, 'REJECTED'), booking(3, 'CANCELLED_BY_CLIENT')]);
    expect(section()).toBeNull();
    expect(el().querySelector('.metrics')).toBeTruthy();
  });

  it('PENDING : Refuser seulement ; CONFIRMED : Terminer et Annuler ; jamais Accepter', async () => {
    await open(EMPLOYEE, [booking(1, 'PENDING'), booking(2, 'CONFIRMED'), booking(3, 'COMPLETED')]);
    expect(section()).toBeTruthy();
    expect(section()!.textContent).toContain('Réservations personnelles à traiter');
    expect(section()!.textContent).toContain(INTRO);
    const cards = section()!.querySelectorAll('.personal-booking');
    expect(cards.length).toBe(2);
    const cardLabels = (i: number) => Array.from(cards[i].querySelectorAll('button')).map(b => b.textContent!.trim());
    expect(cardLabels(0)).toEqual(['Refuser']);
    expect(cardLabels(1)).toEqual(['Terminer', 'Annuler']);
    expect(labels().some(l => /accepter/i.test(l))).toBeFalse();
    expect(cards[0].textContent).toContain('Soin visage');
    expect(cards[0].textContent).toContain('150 DH');
    expect(cards[0].textContent).toContain('22/12/2026');
    expect(cards[0].textContent).toContain('Nadia');
    expect(cards[0].textContent).not.toContain('0600000000');
  });

  it('client supprimé : libellé conservé, aucun bouton, régularisation par le support ; la carte voisine garde ses actions', async () => {
    const REGULARIZE = 'Compte client supprimé : cette réservation doit être régularisée par le support CutCut.';
    await open(EMPLOYEE, [booking(1, 'PENDING', null), booking(2, 'CONFIRMED', null), booking(3, 'CONFIRMED')]);
    const cards = section()!.querySelectorAll('.personal-booking');
    expect(cards.length).toBe(3);
    for (const i of [0, 1]) {
      expect(cards[i].textContent).toContain('Client supprimé');
      expect(cards[i].querySelectorAll('button').length).toBe(0);
      expect(cards[i].querySelector('.personal-regularize')?.textContent?.trim()).toBe(REGULARIZE);
    }
    expect(Array.from(cards[2].querySelectorAll('button')).map(b => b.textContent!.trim())).toEqual(['Terminer', 'Annuler']);
    expect(cards[2].querySelector('.personal-regularize')).toBeNull();
    expect(section()!.querySelector('.count-chip')?.textContent?.trim()).toBe('3');
  });

  it('Refuser : PUT /reject, bouton désactivé pendant l’envoi, puis la réservation quitte la section', async () => {
    await open(EMPLOYEE, [booking(1, 'PENDING'), booking(2, 'CONFIRMED')]);
    buttons()[0].click();
    buttons()[0].click();
    fixture.detectChanges();
    const request: TestRequest = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/bookings/1/reject'));
    expect(buttons().every(b => b.disabled)).toBeTrue();
    request.flush({ ...booking(1, 'REJECTED') });
    await render();
    expect(section()!.querySelectorAll('.personal-booking').length).toBe(1);
    expect(section()!.querySelector('[role="status"]')!.textContent).toContain('Réservation refusée.');
    expect(buttons().every(b => !b.disabled)).toBeTrue();
  });

  it('Terminer et Annuler : routes et corps { barberId: compte }', async () => {
    await open(EMPLOYEE, [booking(2, 'CONFIRMED'), booking(3, 'CONFIRMED')]);
    buttons()[0].click();
    const complete = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/bookings/2/complete'));
    expect(complete.request.body).toEqual({ barberId: ACCOUNT_ID });
    complete.flush(booking(2, 'COMPLETED'));
    await render();
    expect(section()!.textContent).toContain('Réservation terminée.');
    buttons()[1].click();
    const cancel = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('/bookings/3/cancel-by-barber'));
    expect(cancel.request.body).toEqual({ barberId: ACCOUNT_ID });
    cancel.flush(booking(3, 'CANCELLED'));
    await render();
    expect(section()!.querySelectorAll('.personal-booking').length).toBe(0);
    expect(section()!.textContent).toContain('Réservation annulée.');
    http.expectNone(r => r.url.includes('/accept'));
  });

  for (const [status, body, expected] of [
    [409, { message: PENDING_JOIN }, PENDING_JOIN],
    [400, { message: CANCEL_TOO_LATE }, CANCEL_TOO_LATE],
    [404, { message: 'Not Found' }, 'Réservation introuvable.'],
    [403, { message: 'Détail interne' }, 'Accès refusé.'],
  ] as const) {
    it(`${status} : message près de l’action, sans déconnexion`, async () => {
      await open(EMPLOYEE, [booking(2, 'CONFIRMED')]);
      buttons()[1].click();
      http.expectOne(r => r.url.endsWith('/bookings/2/cancel-by-barber')).flush(body, { status, statusText: 'Error' });
      await render();
      const card = section()!.querySelector('.personal-booking')!;
      const alert = card.querySelector('[role="alert"]');
      expect(alert?.textContent?.trim()).toBe(expected);
      expect(router.navigate).not.toHaveBeenCalledWith(['/login'], jasmine.anything());
      expect(localStorage.getItem('auth_user')).not.toBeNull();
      expect(buttons().every(b => !b.disabled)).toBeTrue();
    });
  }

  it('401 sur une action : BookingAuthFailure (déconnexion puis connexion avec retour /employee/dashboard)', async () => {
    await open(EMPLOYEE, [booking(1, 'PENDING')]);
    buttons()[0].click();
    http.expectOne(r => r.url.endsWith('/bookings/1/reject')).flush({}, { status: 401, statusText: 'Unauthorized' });
    await render();
    expect(localStorage.getItem('auth_user')).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { redirect: '/employee/dashboard' } });
  });

  it('échec du chargement : message discret dans la section, reste du tableau de bord utilisable', async () => {
    await open(EMPLOYEE, { status: 500, body: { message: 'boom' } });
    expect(section()!.querySelector('[role="alert"]')!.textContent).toContain('n’ont pas pu être chargées');
    expect(section()!.textContent).not.toContain('boom');
    expect(el().querySelector('.metrics')).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalledWith(['/login'], jasmine.anything());
  });

  it('directeur : le 409 d’approbation s’affiche sous les boutons de décision', async () => {
    const APPROVE_BLOCKED = 'Ce professionnel a encore 1 réservation à traiter sur son profil personnel. Sa demande reste en attente jusqu\'à leur traitement. Aucune opération n\'a été annulée.';
    await open(DIRECTOR);
    component.section = 'team';
    component.applicant = { request: { id: 11, name: 'Sara', email: 'sara@example.test', requestedAt: '2026-12-01T10:00:00', status: 'PENDING' }, services: [] } as any;
    fixture.detectChanges();
    const done = component.decideRequest(true);
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('/team/join-requests/11/approve')).flush({ message: APPROVE_BLOCKED }, { status: 409, statusText: 'Conflict' });
    await done;
    await render();
    const alert = el().querySelector('.applicant .editor-footer + [role="alert"]');
    expect(alert?.textContent?.trim()).toBe(APPROVE_BLOCKED);
    expect(component.applicant).not.toBeNull();
    http.expectNone(r => r.url.endsWith('/team/me'));
  });

  it('candidat : le 409 de saisie du code s’affiche sous le bouton d’envoi', async () => {
    const CLAIM_BLOCKED = 'Votre demande de rattachement ne peut pas encore être envoyée : vous avez encore 1 réservation à traiter. Terminez-les d\'abord. Aucune opération n\'a été annulée.';
    sessionStorage.setItem('cutcut_team_session', JSON.stringify({
      token: 'team-token', userId: ACCOUNT_ID, expiresAt: new Date(Date.now() + 3_600_000).toISOString(), hasTeam: false
    }));
    fixture = TestBed.createComponent(TeamComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/team/me')).flush({ message: 'introuvable' }, { status: 404, statusText: 'Not Found' });
    await settle();
    http.expectOne(r => r.url.endsWith('/team/join-requests/me')).flush(null);
    await render();
    component.invitationCode = 'ABCDEFGHJK';
    const done = component.claim();
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('/team/invitations/claim')).flush({ message: CLAIM_BLOCKED }, { status: 409, statusText: 'Conflict' });
    await done;
    await render();
    const form = Array.from(el().querySelectorAll('.setup-grid form')).find(f => f.querySelector('input[name="invitation"]'))!;
    expect(form.querySelector('[role="alert"]')?.textContent?.trim()).toBe(CLAIM_BLOCKED);
    expect(component.invitationCode).toBe('ABCDEFGHJK');
  });

  it('401 au chargement : une seule redirection, même si deux lectures échouent', async () => {
    await open(EMPLOYEE, { status: 401, body: {} });
    const loginCalls = () => (router.navigate as jasmine.Spy).calls.allArgs().filter(a => a[0][0] === '/login').length;
    expect(loginCalls()).toBe(1);
    void component.loadPersonalBookings();
    await render();
    http.expectNone(isPersonal);
    expect(loginCalls()).toBe(1);
  });
});
