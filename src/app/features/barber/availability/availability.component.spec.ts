import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AuthService } from '../../../core/services/auth.service';
import { SessionService } from '../../../core/services/session.service';
import { TeamService } from '../../../core/services/team.service';
import { BookingAuthFailure } from '../../../core/services/booking-auth-failure';
import { AvailabilityComponent, AVAILABILITY_SESSION_EXPIRED } from './availability.component';

/*
 * Enregistrement des disponibilités d'un indépendant (POST /availability/barber/{id}/schedule).
 * 401 -> reconnexion avec retour /barber/availability, sans relance ; 403/409 -> message près du bouton ;
 * réponse tardive d'un ancien compte ignorée ; copie locale seulement après succès ; un seul POST.
 */
describe('AvailabilityComponent – enregistrement des disponibilités', () => {
  const ID = 7;
  const future = () => new Date(Date.now() + 3_600_000).toISOString();
  const isSave = (r: { method: string; url: string }) => r.method === 'POST' && r.url.endsWith(`/availability/barber/${ID}/schedule`);
  const isPost = (r: { method: string }) => r.method === 'POST';

  let fixture: ComponentFixture<AvailabilityComponent>;
  let component: AvailabilityComponent;
  let http: HttpTestingController;
  let router: Router;
  let session: SessionService;
  let team: TeamService;
  let auth: AuthService;

  const el = (): HTMLElement => fixture.nativeElement;
  const alertText = () => el().querySelector('[role="alert"]')?.textContent?.trim() ?? '';
  const statusText = () => el().querySelector('[role="status"]')?.textContent?.trim() ?? '';
  const saveButton = () => el().querySelector<HTMLButtonElement>('.save-schedule-btn')!;
  const stored = () => localStorage.getItem(`schedule_${ID}`);

  beforeEach(async () => {
    localStorage.removeItem(`schedule_${ID}`);
    await TestBed.configureTestingModule({
      imports: [AvailabilityComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    session = TestBed.inject(SessionService);
    team = TestBed.inject(TeamService);
    auth = TestBed.inject(AuthService);
    session.setSession({ id: ID, name: 'Yassine', email: 'y@x.test', phone: '', role: 'BARBER' } as any);
    team.session.set({ token: 'tok-A', userId: ID, expiresAt: future(), hasTeam: false });
    spyOn(auth, 'logout').and.callFake(() => { team.session.set(null); session.clearSession(); });
    spyOn(router, 'navigate').and.resolveTo(true);

    fixture = TestBed.createComponent(AvailabilityComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`/availability/barber/${ID}/schedule`)).flush([]);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    session.clearSession();
    team.session.set(null);
    localStorage.removeItem(`schedule_${ID}`);
  });

  function clickSave(): void {
    saveButton().click();
    fixture.detectChanges();
  }

  it('succès : confirmation role=status près du bouton et copie locale écrite après la réponse', () => {
    clickSave();
    const req = http.expectOne(isSave);
    expect(stored()).withContext('aucune écriture locale avant la réponse').toBeNull();
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(statusText()).toBe('Disponibilités enregistrées.');
    expect(alertText()).toBe('');
    expect(stored()).not.toBeNull();
  });

  it('401 : reconnexion avec retour /barber/availability, aucune relance ni écriture locale', () => {
    clickSave();
    http.expectOne(isSave).flush({ message: AVAILABILITY_SESSION_EXPIRED }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/barber/availability' } });
    http.expectNone(isPost);
    expect(stored()).toBeNull();
  });

  it('403 : message du serveur près du bouton (role=alert), sans déconnexion ni écriture locale', () => {
    clickSave();
    http.expectOne(isSave).flush({ message: 'Vous ne pouvez gérer que vos propres disponibilités.' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(alertText()).toBe('Vous ne pouvez gérer que vos propres disponibilités.');
    expect(statusText()).toBe('');
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
  });

  it('403 au message inconnu : « Accès refusé. »', () => {
    clickSave();
    http.expectOne(isSave).flush({ message: 'détail interne' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(alertText()).toBe('Accès refusé.');
  });

  it('409 : message du serveur près du bouton, aucune relance', () => {
    const reason = 'Vous êtes employé actif d’un centre : gérez vos disponibilités depuis le tableau de bord Équipe.';
    clickSave();
    http.expectOne(isSave).flush({ message: reason }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(alertText()).toBe(reason);
    http.expectNone(isPost);
    expect(stored()).toBeNull();
    expect(saveButton().disabled).toBeFalse();
  });

  it('réponse tardive d’un ancien compte : ni déconnexion, ni navigation, ni message, ni écriture locale', () => {
    clickSave();
    const req = http.expectOne(isSave);
    // Changement de compte pendant la requête.
    session.setSession({ id: 8, name: 'Autre', email: 'b@x.test', phone: '', role: 'BARBER' } as any);
    team.session.set({ token: 'tok-B', userId: 8, expiresAt: future(), hasTeam: false });
    req.flush({ message: AVAILABILITY_SESSION_EXPIRED }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(alertText()).toBe('');
    expect(statusText()).toBe('');
    expect(localStorage.getItem('schedule_8')).toBeNull();
    localStorage.removeItem('schedule_8');
  });

  it('succès tardif d’un ancien compte : aucune confirmation ni copie locale', () => {
    clickSave();
    const req = http.expectOne(isSave);
    team.session.set({ token: 'tok-B', userId: ID, expiresAt: future(), hasTeam: false });
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(statusText()).toBe('');
    expect(stored()).toBeNull();
  });

  it('double clic : un seul POST', () => {
    component.saveFullSchedule();
    component.saveFullSchedule();
    fixture.detectChanges();
    const reqs = http.match(isSave);
    expect(reqs.length).toBe(1);
    reqs[0].flush(null, { status: 204, statusText: 'No Content' });
  });
});

/*
 * Chargement du planning (GET /availability/barber/{id}/schedule, propriétaire uniquement).
 * Enregistrement bloqué tant que ce GET n'a pas réussi pour la session courante ; la copie locale
 * ne vaut pas chargement ; 401 -> reconnexion (une fois) ; 403 -> message ; autre -> « Réessayer » manuel ;
 * réponse d'un chargement dépassé ou d'une autre session ignorée.
 */
describe('AvailabilityComponent – chargement du planning', () => {
  const A = 7;
  const B = 8;
  const future = () => new Date(Date.now() + 3_600_000).toISOString();
  const isLoad = (id: number) => (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith(`/availability/barber/${id}/schedule`);
  const isPost = (r: { method: string }) => r.method === 'POST';
  const SERVER_SCHEDULE = [{ id: 1, dayOfWeek: 1, startTime: '10:00:00', endTime: '19:00:00', breakStart: '13:00:00', breakEnd: '14:00:00', active: true }];

  let fixture: ComponentFixture<AvailabilityComponent>;
  let component: AvailabilityComponent;
  let http: HttpTestingController;
  let router: Router;
  let session: SessionService;
  let team: TeamService;
  let auth: AuthService;
  let handleSpy: jasmine.Spy;

  const el = (): HTMLElement => fixture.nativeElement;
  const alertText = () => el().querySelector('[role="alert"]')?.textContent?.trim() ?? '';
  const statusText = () => el().querySelector('[role="status"]')?.textContent?.trim() ?? '';
  const saveButton = () => el().querySelector<HTMLButtonElement>('.save-schedule-btn');
  const retryButton = () => el().querySelector<HTMLButtonElement>('.retry-load-btn');
  const key = (id: number) => `schedule_${id}`;
  const form = () => JSON.stringify(component.weeklySchedule());
  const setAccount = (id: number, token: string) => {
    session.setSession({ id, name: 'Pro ' + id, email: `p${id}@x.test`, phone: '', role: 'BARBER' } as any);
    team.session.set({ token, userId: id, expiresAt: future(), hasTeam: false });
  };

  beforeEach(async () => {
    localStorage.removeItem(key(A));
    localStorage.removeItem(key(B));
    await TestBed.configureTestingModule({
      imports: [AvailabilityComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    session = TestBed.inject(SessionService);
    team = TestBed.inject(TeamService);
    auth = TestBed.inject(AuthService);
    setAccount(A, 'tok-A');
    spyOn(auth, 'logout').and.callFake(() => { team.session.set(null); session.clearSession(); });
    spyOn(router, 'navigate').and.resolveTo(true);
    handleSpy = spyOn(TestBed.inject(BookingAuthFailure), 'handle').and.callThrough();
  });

  afterEach(() => {
    http.verify();
    session.clearSession();
    team.session.set(null);
    localStorage.removeItem(key(A));
    localStorage.removeItem(key(B));
  });

  function create(): void {
    fixture = TestBed.createComponent(AvailabilityComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function render(): void {
    fixture.detectChanges();
  }

  /** Enregistrement bloqué : bouton désactivé et méthode sans POST. */
  function expectSaveBlocked(): void {
    expect(saveButton()?.disabled ?? true).withContext('bouton désactivé ou absent').toBeTrue();
    component.saveFullSchedule();
    render();
    http.expectNone(isPost);
  }

  it('pendant le chargement : enregistrement bloqué', () => {
    create();
    expect(component.loadState()).toBe('loading');
    expectSaveBlocked();
    http.expectOne(isLoad(A)).flush([]);
  });

  it('401 : reconnexion une seule fois, message, enregistrement bloqué', () => {
    create();
    http.expectOne(isLoad(A)).flush({ message: 'x' }, { status: 401, statusText: 'Unauthorized' });
    render();
    expect(component.loadState()).toBe('unauthorized');
    expect(handleSpy).toHaveBeenCalledTimes(1);
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/barber/availability' } });
    expect(alertText()).toBe(AVAILABILITY_SESSION_EXPIRED);
    expect(retryButton()).toBeNull();
    expectSaveBlocked();
    expect(handleSpy).toHaveBeenCalledTimes(1);
  });

  it('403 au message connu : message du serveur, sans reconnexion, enregistrement bloqué', () => {
    create();
    http.expectOne(isLoad(A)).flush({ message: 'Vous ne pouvez consulter que vos propres disponibilités.' }, { status: 403, statusText: 'Forbidden' });
    render();
    expect(component.loadState()).toBe('forbidden');
    expect(alertText()).toBe('Vous ne pouvez consulter que vos propres disponibilités.');
    expect(handleSpy).not.toHaveBeenCalled();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expectSaveBlocked();
  });

  it('403 « tableau de bord Équipe » : message du serveur', () => {
    create();
    http.expectOne(isLoad(A)).flush({ message: 'Utilisez le tableau de bord Équipe pour cette action.' }, { status: 403, statusText: 'Forbidden' });
    render();
    expect(alertText()).toBe('Utilisez le tableau de bord Équipe pour cette action.');
    expectSaveBlocked();
  });

  it('403 sans message connu : « Accès refusé. »', () => {
    create();
    http.expectOne(isLoad(A)).flush({ message: 'détail interne' }, { status: 403, statusText: 'Forbidden' });
    render();
    expect(alertText()).toBe('Accès refusé.');
    expectSaveBlocked();
  });

  it('500 : message d’échec, bouton « Réessayer », aucun nouvel essai automatique, enregistrement bloqué', () => {
    create();
    http.expectOne(isLoad(A)).flush({}, { status: 500, statusText: 'Server Error' });
    render();
    expect(component.loadState()).toBe('error');
    expect(alertText()).toBe('Impossible de charger votre planning.');
    expect(retryButton()?.textContent?.trim()).toBe('Réessayer');
    expect(saveButton()?.getAttribute('aria-describedby')).toBe('availability-save-feedback');
    expect(handleSpy).not.toHaveBeenCalled();
    http.expectNone(isLoad(A));
    expectSaveBlocked();
  });

  it('« Réessayer » relance un seul GET, uniquement au clic, puis autorise l’enregistrement', () => {
    create();
    http.expectOne(isLoad(A)).flush({}, { status: 500, statusText: 'Server Error' });
    render();
    http.expectNone(isLoad(A));
    retryButton()!.click();
    render();
    http.expectOne(isLoad(A)).flush(SERVER_SCHEDULE);
    render();
    http.expectNone(isLoad(A));
    expect(component.loadState()).toBe('ready');
    expect(alertText()).toBe('');
    expect(saveButton()!.disabled).toBeFalse();
  });

  it('copie locale présente mais GET en échec : affichage pré-rempli, enregistrement bloqué', () => {
    const cached = JSON.parse(JSON.stringify([{ id: 1, active: true, startTime: '09:30', endTime: '17:00', breakStart: '12:00', breakEnd: '12:30' }]));
    localStorage.setItem(key(A), JSON.stringify(cached));
    create();
    expect(component.weeklySchedule()[0].startTime).toBe('09:30');
    http.expectOne(isLoad(A)).flush({}, { status: 500, statusText: 'Server Error' });
    render();
    expect(component.weeklySchedule()[0].startTime).toBe('09:30');
    expect(component.canSave()).toBeFalse();
    expectSaveBlocked();
    expect(localStorage.getItem(key(A))).toBe(JSON.stringify(cached));
  });

  for (const outcome of ['succès', '401', '403', '500'] as const) {
    it(`changement de compte pendant le chargement (${outcome}) : rien n’est écrit, aucun message ni reconnexion`, () => {
      create();
      const req = http.expectOne(isLoad(A));
      const before = form();
      setAccount(B, 'tok-B');
      if (outcome === 'succès') req.flush(SERVER_SCHEDULE);
      if (outcome === '401') req.flush({ message: 'x' }, { status: 401, statusText: 'Unauthorized' });
      if (outcome === '403') req.flush({ message: 'Vous ne pouvez consulter que vos propres disponibilités.' }, { status: 403, statusText: 'Forbidden' });
      if (outcome === '500') req.flush({}, { status: 500, statusText: 'Server Error' });
      render();
      expect(form()).toBe(before);
      expect(localStorage.getItem(key(A))).toBeNull();
      expect(localStorage.getItem(key(B))).toBeNull();
      expect(component.loadError()).toBe('');
      expect(alertText()).toBe('');
      expect(statusText()).toBe('');
      expect(handleSpy).not.toHaveBeenCalled();
      expect(auth.logout).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(component.canSave()).toBeFalse();
      component.saveFullSchedule();
      http.expectNone(isPost);
    });
  }

  it('chargement dépassé : seule la réponse du dernier chargement est appliquée', () => {
    create();
    const first = http.expectOne(isLoad(A));
    component.loadSavedSchedule();
    const second = http.expectOne(isLoad(A));
    first.flush(SERVER_SCHEDULE);
    expect(component.loadState()).toBe('loading');
    expect(component.weeklySchedule()[0].startTime).toBe('08:00');
    expect(localStorage.getItem(key(A))).toBeNull();
    second.flush([]);
    render();
    expect(component.loadState()).toBe('ready');
    expect(component.weeklySchedule()[0].startTime).toBe('08:00');
  });

  it('succès : formulaire rempli et copie écrite sous la clé du compte qui a chargé', () => {
    create();
    http.expectOne(isLoad(A)).flush(SERVER_SCHEDULE);
    render();
    expect(component.weeklySchedule()[0].startTime).toBe('10:00');
    expect(JSON.parse(localStorage.getItem(key(A))!)[0].startTime).toBe('10:00');
    expect(localStorage.getItem(key(B))).toBeNull();
    expect(saveButton()!.disabled).toBeFalse();
  });

  it('chargement réussi pour A puis passage à B : enregistrement refusé, aucun POST', () => {
    create();
    http.expectOne(isLoad(A)).flush(SERVER_SCHEDULE);
    render();
    setAccount(B, 'tok-B');
    render();
    expect(saveButton()!.disabled).toBeTrue();
    component.saveFullSchedule();
    http.expectNone(isPost);
    expect(localStorage.getItem(key(B))).toBeNull();
  });

  it('même compte, autre jeton après le chargement : enregistrement refusé, aucun POST', () => {
    create();
    http.expectOne(isLoad(A)).flush([]);
    render();
    team.session.set({ token: 'tok-A2', userId: A, expiresAt: future(), hasTeam: false });
    render();
    expect(saveButton()!.disabled).toBeTrue();
    component.saveFullSchedule();
    http.expectNone(isPost);
  });

  it('POST tardif d’un ancien compte (autre id) : ni confirmation, ni copie locale sous aucune clé', () => {
    create();
    http.expectOne(isLoad(A)).flush([]);
    render();
    saveButton()!.click();
    render();
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith(`/availability/barber/${A}/schedule`));
    setAccount(B, 'tok-B');
    req.flush(null, { status: 204, statusText: 'No Content' });
    render();
    expect(statusText()).toBe('');
    expect(alertText()).toBe('');
    expect(localStorage.getItem(key(A))).toBeNull();
    expect(localStorage.getItem(key(B))).toBeNull();
  });

  it('POST tardif d’un ancien compte en erreur 500 : aucun message', () => {
    create();
    http.expectOne(isLoad(A)).flush([]);
    render();
    component.saveFullSchedule();
    const req = http.expectOne(isPost);
    setAccount(B, 'tok-B');
    req.flush({}, { status: 500, statusText: 'Server Error' });
    render();
    expect(alertText()).toBe('');
    expect(handleSpy).not.toHaveBeenCalled();
  });

  it('chargement réussi puis enregistrement : un seul POST et confirmation existante', () => {
    create();
    http.expectOne(isLoad(A)).flush([]);
    render();
    saveButton()!.click();
    render();
    const reqs = http.match(isPost);
    expect(reqs.length).toBe(1);
    reqs[0].flush(null, { status: 204, statusText: 'No Content' });
    render();
    expect(statusText()).toBe('Disponibilités enregistrées.');
    expect(localStorage.getItem(key(A))).not.toBeNull();
    http.expectNone(isPost);
  });

  /*
   * Changement de compte sans destruction du composant (plusieurs onglets, par exemple) :
   * aucun horaire de A ne subsiste pour B ; enregistrement bloqué jusqu'au chargement réussi de B.
   */
  describe('changement de compte sans destruction de la page', () => {
    const A_SERVER = [
      { id: 1, dayOfWeek: 1, startTime: '10:00:00', endTime: '19:00:00', breakStart: '13:00:00', breakEnd: '14:00:00', active: true },
      { id: 2, dayOfWeek: 2, startTime: '07:00:00', endTime: '15:00:00', breakStart: '11:00:00', breakEnd: '11:30:00', active: false },
      { id: 6, dayOfWeek: 6, startTime: '10:00:00', endTime: '14:00:00', breakStart: '12:00:00', breakEnd: '12:30:00', active: true },
    ];
    const A_CACHE = [
      { id: 1, active: true, startTime: '09:30', endTime: '17:00', breakStart: '12:00', breakEnd: '12:30' },
      { id: 7, active: true, startTime: '10:00', endTime: '16:00', breakStart: '12:00', breakEnd: '12:30' },
    ];
    let defaults: string;

    /** Crée la page et lit les valeurs par défaut avant toute réponse (aucune copie locale de A au départ). */
    function createWithDefaults(): void {
      create();
      defaults = form();
    }

    it('A en échec avec copie locale, passage à B, « Réessayer », GET B [] : valeurs par défaut, ready, un seul POST par défaut', () => {
      localStorage.setItem(key(A), JSON.stringify(A_CACHE));
      create();
      expect(component.weeklySchedule()[0].startTime).toBe('09:30');
      http.expectOne(isLoad(A)).flush({}, { status: 500, statusText: 'Server Error' });
      render();
      expect(component.weeklySchedule()[0].startTime).toBe('09:30');
      expect(alertText()).toBe('Impossible de charger votre planning.');

      setAccount(B, 'tok-B');
      render();
      // Affichage de A retiré dès le changement de session ; messages de A effacés ; enregistrement bloqué.
      expect(component.weeklySchedule()[0].startTime).toBe('08:00');
      expect(component.weeklySchedule()[6].active).toBeFalse();
      expect(alertText()).toBe('');
      expectSaveBlocked();

      retryButton()!.click();
      render();
      expect(component.loadState()).toBe('loading');
      expect(component.weeklySchedule()[0].startTime).toBe('08:00');
      http.expectNone(isLoad(A));
      http.expectOne(isLoad(B)).flush([]);
      render();

      expect(component.loadState()).toBe('ready');
      expect(component.canSave()).toBeTrue();
      const after = JSON.parse(form());
      expect(after.map((d: any) => [d.startTime, d.endTime, d.breakStart, d.breakEnd, d.active])).toEqual([
        ['08:00', '20:00', '12:00', '13:00', true],
        ['08:00', '20:00', '12:00', '13:00', true],
        ['08:00', '20:00', '12:00', '13:00', true],
        ['08:00', '20:00', '12:00', '13:00', true],
        ['08:00', '20:00', '12:00', '13:00', true],
        ['09:00', '18:00', '12:00', '13:00', false],
        ['09:00', '18:00', '12:00', '13:00', false],
      ]);
      expect(localStorage.getItem(key(B))).toBeNull();
      expect(localStorage.getItem(key(A))).toBe(JSON.stringify(A_CACHE));

      saveButton()!.click();
      saveButton()!.click();
      render();
      const posts = http.match(isPost);
      expect(posts.length).toBe(1);
      expect(posts[0].request.url).toContain(`/availability/barber/${B}/schedule`);
      expect(posts[0].request.body).toEqual(after.map((d: any) => ({
        dayOfWeek: d.id, startTime: d.startTime, endTime: d.endTime, breakStart: d.breakStart, breakEnd: d.breakEnd, active: d.active
      })));
      expect(posts[0].request.body[0].startTime).toBe('08:00');
      expect(posts[0].request.body[6]).toEqual(jasmine.objectContaining({ dayOfWeek: 7, active: false }));
      posts[0].flush(null, { status: 204, statusText: 'No Content' });
      render();
      http.expectNone(isPost);
    });

    it('A chargé (horaires non par défaut), passage à B : valeurs par défaut, enregistrement bloqué jusqu’au chargement de B', () => {
      createWithDefaults();
      http.expectOne(isLoad(A)).flush(A_SERVER);
      render();
      expect(component.weeklySchedule()[0].startTime).toBe('10:00');
      expect(form()).not.toBe(defaults);

      setAccount(B, 'tok-B');
      render();
      expect(form()).toBe(defaults);
      expect(component.canSave()).toBeFalse();
      expectSaveBlocked();

      retryButton()!.click();
      render();
      const req = http.expectOne(isLoad(B));
      expect(form()).toBe(defaults);
      component.saveFullSchedule();
      http.expectNone(isPost);
      req.flush([]);
      render();
      expect(form()).toBe(defaults);
      expect(component.loadState()).toBe('ready');
      expect(saveButton()!.disabled).toBeFalse();
    });

    it('même compte, autre jeton après le chargement : l’affichage revient aux valeurs par défaut', () => {
      createWithDefaults();
      http.expectOne(isLoad(A)).flush(A_SERVER);
      render();
      team.session.set({ token: 'tok-A2', userId: A, expiresAt: future(), hasTeam: false });
      render();
      expect(form()).toBe(defaults);
      expectSaveBlocked();
    });

    it('déconnexion pendant que la page est ouverte : valeurs par défaut, message de session, enregistrement bloqué', () => {
      createWithDefaults();
      http.expectOne(isLoad(A)).flush(A_SERVER);
      render();
      session.clearSession();
      team.session.set(null);
      render();
      expect(form()).toBe(defaults);
      expect(component.loadState()).toBe('unauthorized');
      expect(alertText()).toBe(AVAILABILITY_SESSION_EXPIRED);
      expectSaveBlocked();
    });

    it('pré-remplissage : seule la clé du compte courant (B) est lue', () => {
      localStorage.setItem(key(A), JSON.stringify(A_CACHE));
      const bCache = [{ id: 3, active: true, startTime: '11:00', endTime: '18:00', breakStart: '14:00', breakEnd: '14:30' }];
      localStorage.setItem(key(B), JSON.stringify(bCache));
      create();
      http.expectOne(isLoad(A)).flush({}, { status: 500, statusText: 'Server Error' });
      render();
      setAccount(B, 'tok-B');
      render();

      const getItem = spyOn(Storage.prototype, 'getItem').and.callThrough();
      retryButton()!.click();
      render();
      const scheduleReads = getItem.calls.allArgs().map(args => args[0]).filter(k => String(k).startsWith('schedule_'));
      expect(scheduleReads).toEqual([key(B)]);
      // Copie de B appliquée sur les valeurs par défaut ; rien de la copie de A (lundi 09:30, dimanche actif).
      expect(component.weeklySchedule()[0].startTime).toBe('08:00');
      expect(component.weeklySchedule()[2].startTime).toBe('11:00');
      expect(component.weeklySchedule()[6].active).toBeFalse();
      expect(component.canSave()).toBeFalse();
      http.expectOne(isLoad(B)).flush({}, { status: 500, statusText: 'Server Error' });
      render();
      expect(component.weeklySchedule()[2].startTime).toBe('11:00');
      expect(component.weeklySchedule()[0].startTime).toBe('08:00');
      expectSaveBlocked();
    });

    it('GET non vide pour B : fusion sur les valeurs par défaut, pas sur l’affichage de A', () => {
      createWithDefaults();
      http.expectOne(isLoad(A)).flush(A_SERVER);
      render();
      setAccount(B, 'tok-B');
      render();
      retryButton()!.click();
      render();
      http.expectOne(isLoad(B)).flush([
        { id: 9, dayOfWeek: 1, startTime: '09:00:00', endTime: '17:00:00', breakStart: '12:30:00', breakEnd: '13:00:00', active: true },
      ]);
      render();
      const days = component.weeklySchedule();
      expect(days[0]).toEqual(jasmine.objectContaining({ startTime: '09:00', endTime: '17:00', breakStart: '12:30', breakEnd: '13:00', active: true }));
      // Mardi et samedi : valeurs par défaut, pas celles de A.
      const def = JSON.parse(defaults);
      expect(days[1]).toEqual(def[1]);
      expect(days[5]).toEqual(def[5]);
      expect(days.slice(1)).toEqual(def.slice(1));
      expect(JSON.parse(localStorage.getItem(key(B))!)[1]).toEqual(def[1]);
      expect(component.canSave()).toBeTrue();
    });

    it('réponse tardive de A après « Réessayer » pour B : ignorée', () => {
      createWithDefaults();
      const aReq = http.expectOne(isLoad(A));
      setAccount(B, 'tok-B');
      render();
      retryButton()!.click();
      render();
      const bReq = http.expectOne(isLoad(B));
      aReq.flush(A_SERVER);
      render();
      expect(form()).toBe(defaults);
      expect(component.loadState()).toBe('loading');
      bReq.flush([]);
      render();
      expect(form()).toBe(defaults);
      expect(component.loadState()).toBe('ready');
      expect(localStorage.getItem(key(A))).toBeNull();
    });
  });

  /*
   * GET réussi avec une liste vide : seule la copie locale du compte qui a chargé est supprimée,
   * pour qu'un échec ultérieur ne réaffiche pas d'anciens horaires. Une réponse ignorée ne supprime rien.
   */
  describe('copie locale et réponse serveur vide', () => {
    const OTHER_SCHEDULE_KEY = 'schedule_99';
    const THIRD_KEY = 'cutcut_unrelated_key';
    const A_CACHE = [
      { id: 1, active: true, startTime: '09:30', endTime: '17:00', breakStart: '12:00', breakEnd: '12:30' },
      { id: 7, active: true, startTime: '10:00', endTime: '16:00', breakStart: '12:00', breakEnd: '12:30' },
    ];
    const B_CACHE = [{ id: 3, active: true, startTime: '11:00', endTime: '18:00', breakStart: '14:00', breakEnd: '14:30' }];
    const DEFAULTS = [
      ['08:00', '20:00', '12:00', '13:00', true],
      ['08:00', '20:00', '12:00', '13:00', true],
      ['08:00', '20:00', '12:00', '13:00', true],
      ['08:00', '20:00', '12:00', '13:00', true],
      ['08:00', '20:00', '12:00', '13:00', true],
      ['09:00', '18:00', '12:00', '13:00', false],
      ['09:00', '18:00', '12:00', '13:00', false],
    ];
    const shown = () => component.weeklySchedule().map(d => [d.startTime, d.endTime, d.breakStart, d.breakEnd, d.active]);

    beforeEach(() => {
      localStorage.setItem(key(A), JSON.stringify(A_CACHE));
      localStorage.setItem(key(B), JSON.stringify(B_CACHE));
      localStorage.setItem(OTHER_SCHEDULE_KEY, '[{"id":1}]');
      localStorage.setItem(THIRD_KEY, 'keep-me');
    });

    afterEach(() => {
      localStorage.removeItem(OTHER_SCHEDULE_KEY);
      localStorage.removeItem(THIRD_KEY);
    });

    function expectOthersIntact(): void {
      expect(localStorage.getItem(key(B))).toBe(JSON.stringify(B_CACHE));
      expect(localStorage.getItem(OTHER_SCHEDULE_KEY)).toBe('[{"id":1}]');
      expect(localStorage.getItem(THIRD_KEY)).toBe('keep-me');
    }

    /** Copie de A non par défaut, GET de A → [] : copie de A supprimée, valeurs par défaut, autres clés intactes. */
    function loadEmptyForA(): void {
      create();
      expect(component.weeklySchedule()[0].startTime).toBe('09:30');
      expect(component.weeklySchedule()[6].active).toBeTrue();
      const removeItem = spyOn(Storage.prototype, 'removeItem').and.callThrough();
      http.expectOne(isLoad(A)).flush([]);
      render();
      expect(removeItem.calls.allArgs()).toEqual([[key(A)]]);
      expect(localStorage.getItem(key(A))).toBeNull();
      expect(shown()).toEqual(DEFAULTS);
      expect(component.loadState()).toBe('ready');
      expectOthersIntact();
    }

    function expectFailedWithoutOldHours(): void {
      http.expectOne(isLoad(A)).flush({}, { status: 500, statusText: 'Server Error' });
      render();
      expect(shown()).toEqual(DEFAULTS);
      expect(component.loadState()).toBe('error');
      expect(alertText()).toBe('Impossible de charger votre planning.');
      expect(component.canSave()).toBeFalse();
      expect(saveButton()?.disabled ?? true).toBeTrue();
      expectSaveBlocked();
      expect(localStorage.getItem(key(A))).toBeNull();
      expectOthersIntact();
    }

    it('copie locale existante → réponse serveur vide → « Réessayer » en échec : anciens horaires absents, enregistrement bloqué', () => {
      loadEmptyForA();
      component.retryLoad();
      render();
      expect(component.loadState()).toBe('loading');
      expect(shown()).toEqual(DEFAULTS);
      expectFailedWithoutOldHours();
    });

    it('copie locale existante → réponse serveur vide → nouvelle instance en échec : anciens horaires absents, enregistrement bloqué', () => {
      loadEmptyForA();
      fixture.destroy();
      create();
      expect(component.loadState()).toBe('loading');
      expect(shown()).toEqual(DEFAULTS);
      expectFailedWithoutOldHours();
    });

    it('réponse [] tardive d’un ancien compte : aucune clé supprimée', () => {
      create();
      const aReq = http.expectOne(isLoad(A));
      setAccount(B, 'tok-B');
      render();
      const removeItem = spyOn(Storage.prototype, 'removeItem').and.callThrough();
      aReq.flush([]);
      render();
      expect(removeItem).not.toHaveBeenCalled();
      expect(localStorage.getItem(key(A))).toBe(JSON.stringify(A_CACHE));
      expectOthersIntact();
      expect(component.canSave()).toBeFalse();
    });

    it('réponse [] d’un chargement dépassé (même compte) : aucune clé supprimée', () => {
      create();
      const first = http.expectOne(isLoad(A));
      component.loadSavedSchedule();
      const second = http.expectOne(isLoad(A));
      const removeItem = spyOn(Storage.prototype, 'removeItem').and.callThrough();
      first.flush([]);
      render();
      expect(removeItem).not.toHaveBeenCalled();
      expect(localStorage.getItem(key(A))).toBe(JSON.stringify(A_CACHE));
      expect(component.loadState()).toBe('loading');
      second.flush({}, { status: 500, statusText: 'Server Error' });
      render();
      expect(removeItem).not.toHaveBeenCalled();
      expect(localStorage.getItem(key(A))).toBe(JSON.stringify(A_CACHE));
      expectOthersIntact();
      expectSaveBlocked();
    });
  });
});

/*
 * Déconnexion web : seule la copie `schedule_{id}` du compte qui se déconnecte est supprimée,
 * y compris par le chemin 401 de BookingAuthFailure ; la connexion d'un autre compte n'efface rien.
 */
describe('AuthService.logout – copie locale du planning', () => {
  const A = 7;
  const B = 8;
  let session: SessionService;
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    });
    session = TestBed.inject(SessionService);
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    localStorage.setItem(`schedule_${A}`, '[]');
    localStorage.setItem(`schedule_${B}`, '[]');
    localStorage.setItem('cc_unrelated_key', 'keep');
    session.setSession({ id: A, name: 'A', email: 'a@x.test', phone: '', role: 'BARBER' } as any);
  });

  afterEach(() => {
    http.match(() => true).forEach(r => r.flush(null));
    session.clearSession();
    ['schedule_7', 'schedule_8', 'cc_unrelated_key'].forEach(k => localStorage.removeItem(k));
  });

  it('supprime seulement schedule_{id} du compte qui se déconnecte', () => {
    auth.logout();
    expect(localStorage.getItem(`schedule_${A}`)).toBeNull();
    expect(localStorage.getItem(`schedule_${B}`)).toBe('[]');
    expect(localStorage.getItem('cc_unrelated_key')).toBe('keep');
    expect(session.userId()).toBeNull();
  });

  it('sans session : aucune clé supprimée', () => {
    session.clearSession();
    auth.logout();
    expect(localStorage.getItem(`schedule_${A}`)).toBe('[]');
    expect(localStorage.getItem(`schedule_${B}`)).toBe('[]');
  });

  it('chemin 401 de BookingAuthFailure : même suppression ciblée', () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    const bookingAuth = TestBed.inject(BookingAuthFailure);
    const outcome = bookingAuth.handle({ status: 401 }, bookingAuth.capture(), '/barber/availability');
    expect(outcome.kind).toBe('expired');
    expect(localStorage.getItem(`schedule_${A}`)).toBeNull();
    expect(localStorage.getItem(`schedule_${B}`)).toBe('[]');
    expect(localStorage.getItem('cc_unrelated_key')).toBe('keep');
  });

  it('connexion locale d’un autre compte : la copie du précédent n’est pas effacée', () => {
    session.setSession({ id: B, name: 'B', email: 'b@x.test', phone: '', role: 'BARBER' } as any);
    expect(localStorage.getItem(`schedule_${A}`)).toBe('[]');
    expect(localStorage.getItem(`schedule_${B}`)).toBe('[]');
  });
});
