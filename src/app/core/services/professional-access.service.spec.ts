import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { AuthResponse } from '../models/auth.models';
import { PrivateHomeService } from './private-home-service.service';
import { ProfessionalAccessService, safeProfessionalRedirect } from './professional-access.service';
import { SessionService } from './session.service';
import { TeamService } from './team.service';

const API = environment.apiBaseUrl.replace(/\/$/, '');
const CLASSIFY = API + '/account/professional-classification';
const ME = API + '/team/me';
const TOKEN = 'a'.repeat(43);

describe('ProfessionalAccessService', () => {
  let http: HttpTestingController;
  let access: ProfessionalAccessService;
  let session: SessionService;
  let privateHome: PrivateHomeService;
  let team: TeamService;

  function login(id = 7, role: 'BARBER' | 'CLIENT' | 'ADMIN' = 'BARBER', token: string | null = TOKEN) {
    const response = { id, role, name: 'Pro', email: 'pro@test.ma', homeServiceToken: token ?? undefined } as unknown as AuthResponse;
    session.setSession(response);
    privateHome.acceptLogin(response);
  }
  function teamSession(userId = 7) {
    team.session.set({ token: 'b'.repeat(43), userId, expiresAt: new Date(Date.now() + 3600000).toISOString(), hasTeam: true });
  }
  function context(director: boolean) {
    return { establishmentId: 1, name: 'Centre', activity: 'COIFFURE', director, myMemberId: 3, members: [] };
  }
  async function settle() { for (let i = 0; i < 5; i++) await Promise.resolve(); }
  async function flushClassification(body: unknown, init?: { status: number; statusText: string }) {
    await settle();
    const req = http.expectOne(CLASSIFY);
    expect(req.request.headers.get('Authorization')).toBe('Bearer ' + TOKEN);
    expect(req.request.params.keys().length).toBe(0);
    req.flush(body as object, init);
    await settle();
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    access = TestBed.inject(ProfessionalAccessService);
    session = TestBed.inject(SessionService);
    privateHome = TestBed.inject(PrivateHomeService);
    team = TestBed.inject(TeamService);
  });

  afterEach(() => {
    http.match(() => true).forEach(req => { if (!req.cancelled) req.flush({}); });
    localStorage.clear();
    sessionStorage.clear();
  });

  it('classe un indépendant sans appel équipe', async () => {
    login();
    const result = access.resolve();
    expect(access.state()).toBe('LOADING');
    await flushClassification({ accountId: 7, professionalType: 'INDEPENDENT' });
    expect(await result).toBe('INDEPENDENT');
    http.expectNone(ME);
  });

  it('classe un directeur après /team/me vérifié', async () => {
    login(); teamSession();
    const result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'DIRECTOR' });
    http.expectOne(ME).flush(context(true));
    expect(await result).toBe('DIRECTOR');
  });

  it('classe un employé actif après /team/me vérifié', async () => {
    login(); teamSession();
    const result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'EMPLOYEE' });
    http.expectOne(ME).flush(context(false));
    expect(await result).toBe('EMPLOYEE');
  });

  it('exige une connexion sans jeton porteur, sans appel réseau', async () => {
    login(7, 'BARBER', null);
    expect(await access.resolve()).toBe('AUTH_REQUIRED');
    http.expectNone(CLASSIFY);
  });

  it('ne classe pas un compte client ou administrateur', async () => {
    login(8, 'CLIENT', null);
    expect(await access.resolve()).toBe('AUTH_REQUIRED');
    login(9, 'ADMIN');
    expect(await access.resolve()).toBe('AUTH_REQUIRED');
    http.expectNone(CLASSIFY);
  });

  it('401 efface le jeton porteur et exige une connexion', async () => {
    login();
    const result = access.resolve();
    await flushClassification({}, { status: 401, statusText: 'Unauthorized' });
    expect(await result).toBe('AUTH_REQUIRED');
    expect(privateHome.ready()).toBeFalse();
  });

  it('403 exige une connexion, jamais INDEPENDENT', async () => {
    login();
    const result = access.resolve();
    await flushClassification({}, { status: 403, statusText: 'Forbidden' });
    expect(await result).toBe('AUTH_REQUIRED');
  });

  it('5xx donne ERROR', async () => {
    login();
    const result = access.resolve();
    await flushClassification({}, { status: 503, statusText: 'Unavailable' });
    expect(await result).toBe('ERROR');
  });

  it('erreur réseau donne ERROR', async () => {
    login();
    const result = access.resolve();
    await settle();
    http.expectOne(CLASSIFY).error(new ProgressEvent('error'));
    expect(await result).toBe('ERROR');
  });

  it('type inconnu ou champ absent donne ERROR', async () => {
    login();
    let result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'OWNER' });
    expect(await result).toBe('ERROR');
    access.invalidate();
    result = access.resolve();
    await flushClassification({ accountId: 7 });
    expect(await result).toBe('ERROR');
    access.invalidate();
    result = access.resolve();
    await flushClassification({ professionalType: 'INDEPENDENT' });
    expect(await result).toBe('ERROR');
  });

  it('accountId différent du compte stocké : jeton effacé et connexion exigée', async () => {
    login();
    const result = access.resolve();
    await flushClassification({ accountId: 99, professionalType: 'DIRECTOR' });
    expect(await result).toBe('AUTH_REQUIRED');
    expect(privateHome.ready()).toBeFalse();
    http.expectNone(ME);
  });

  it('directeur sans session équipe : reconnexion équipe', async () => {
    login();
    const result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'DIRECTOR' });
    expect(await result).toBe('TEAM_AUTH_REQUIRED');
    http.expectNone(ME);
  });

  it('session équipe expirée ou d’un autre compte : reconnexion équipe', async () => {
    login();
    team.session.set({ token: 'b'.repeat(43), userId: 7, expiresAt: new Date(Date.now() - 1000).toISOString(), hasTeam: true });
    let result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'EMPLOYEE' });
    expect(await result).toBe('TEAM_AUTH_REQUIRED');
    teamSession(42);
    access.invalidate();
    result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'EMPLOYEE' });
    expect(await result).toBe('TEAM_AUTH_REQUIRED');
    expect(team.session()).toBeNull();
  });

  it('session équipe invalide (401 /team/me) : reconnexion équipe et session effacée', async () => {
    login(); teamSession();
    const result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'DIRECTOR' });
    http.expectOne(ME).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await result).toBe('TEAM_AUTH_REQUIRED');
    expect(team.session()).toBeNull();
  });

  it('/team/me 404 : une seule reclassification puis ERROR', async () => {
    login(); teamSession();
    const result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'EMPLOYEE' });
    http.expectOne(ME).flush({}, { status: 404, statusText: 'Not Found' });
    await flushClassification({ accountId: 7, professionalType: 'EMPLOYEE' });
    http.expectOne(ME).flush({}, { status: 404, statusText: 'Not Found' });
    expect(await result).toBe('ERROR');
    http.expectNone(CLASSIFY);
  });

  it('employé retiré : reclassé indépendant, aucun accès à l’ancien centre', async () => {
    login(); teamSession();
    const result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'EMPLOYEE' });
    http.expectOne(ME).flush({}, { status: 404, statusText: 'Not Found' });
    await flushClassification({ accountId: 7, professionalType: 'INDEPENDENT' });
    expect(await result).toBe('INDEPENDENT');
    expect(team.workspace()).toBeNull();
  });

  it('directeur mais /team/me non directeur : ERROR après une reclassification', async () => {
    login(); teamSession();
    const result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'DIRECTOR' });
    http.expectOne(ME).flush(context(false));
    await flushClassification({ accountId: 7, professionalType: 'DIRECTOR' });
    http.expectOne(ME).flush(context(false));
    expect(await result).toBe('ERROR');
  });

  it('/team/me 5xx donne ERROR', async () => {
    login(); teamSession();
    const result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'DIRECTOR' });
    http.expectOne(ME).flush({}, { status: 500, statusText: 'Error' });
    expect(await result).toBe('ERROR');
  });

  it('une seule requête en vol et résultat mis en cache', async () => {
    login();
    const first = access.resolve();
    const second = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'INDEPENDENT' });
    expect(await first).toBe('INDEPENDENT');
    expect(await second).toBe('INDEPENDENT');
    expect(await access.resolve()).toBe('INDEPENDENT');
    http.expectNone(CLASSIFY);
  });

  it('invalide le cache à la déconnexion et au changement de compte', async () => {
    login();
    let result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'INDEPENDENT' });
    await result;
    session.logout();
    expect(await access.resolve()).toBe('AUTH_REQUIRED');
    login(8);
    result = access.resolve();
    await settle();
    const req = http.expectOne(CLASSIFY);
    req.flush({ accountId: 8, professionalType: 'INDEPENDENT' });
    expect(await result).toBe('INDEPENDENT');
  });

  it('invalide le cache après createEstablishment', async () => {
    login(); teamSession();
    let result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'INDEPENDENT' });
    expect(await result).toBe('INDEPENDENT');
    team.createEstablishment('Centre', 'COIFFURE').subscribe();
    http.expectOne(API + '/team/establishments').flush(context(true));
    result = access.resolve();
    await flushClassification({ accountId: 7, professionalType: 'DIRECTOR' });
    http.expectOne(ME).flush(context(true));
    expect(await result).toBe('DIRECTOR');
  });

  it('ignore un résultat arrivé après un changement de compte', async () => {
    login();
    const result = access.resolve();
    await settle();
    const stale = http.expectOne(CLASSIFY);
    login(8);
    stale.flush({ accountId: 7, professionalType: 'DIRECTOR' });
    await settle();
    http.expectOne(CLASSIFY).flush({ accountId: 8, professionalType: 'INDEPENDENT' });
    expect(await result).toBe('INDEPENDENT');
  });
});

describe('safeProfessionalRedirect', () => {
  it('accepte les routes professionnelles internes', () => {
    for (const url of ['/barber/dashboard', '/establishment/dashboard?section=wallet', '/employee/dashboard', '/establishment/setup', '/team?mode=join']) {
      expect(safeProfessionalRedirect(url)).toBe(url);
    }
  });

  it('refuse les URL externes ou ambiguës', () => {
    for (const url of ['//evil.com', 'https://evil.com', '/\\evil', '/\\\\evil.com', 'javascript:alert(1)', '/barber/dashboard?x=https://evil.com',
      '/%2F%2Fevil.com', '/admin/dashboard', '/centres/1', '', null, undefined, 'barber/dashboard', '/barber/dashboard#x', ' /team']) {
      expect(safeProfessionalRedirect(url)).withContext(String(url)).toBeNull();
    }
  });
});
