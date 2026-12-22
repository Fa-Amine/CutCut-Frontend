import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { SessionService } from '../services/session.service';
import { TOKEN, storeSession } from '../../testing/session';
import { authInterceptor } from './auth.interceptor';

const API = environment.apiBaseUrl;

describe('authInterceptor', () => {
  let http: HttpClient;
  let server: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    storeSession('CLIENT');
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
    ] });
    http = TestBed.inject(HttpClient);
    server = TestBed.inject(HttpTestingController);
  });
  afterEach(() => localStorage.clear());

  it('envoie le jeton à l’API et jamais d’identifiant de compte', () => {
    http.get(`${API}/clients/7`).subscribe();
    const { headers } = server.expectOne(`${API}/clients/7`).request;
    expect(headers.get('Authorization')).toBe(`Bearer ${TOKEN}`);
    expect(headers.has('X-User-Id')).toBeFalse();
  });

  it('n’envoie jamais le jeton ailleurs, même à un nom de domaine ressemblant', () => {
    for (const url of ['https://router.project-osrm.org/route', API.replace('.online', '.online.pirate.example') + '/x']) {
      http.get(url).subscribe();
      expect(server.expectOne(url).request.headers.has('Authorization')).toBeFalse();
    }
  });

  it('ferme la session et mène à la connexion sur un 401', fakeAsync(() => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http.get(`${API}/bookings/client/7`).subscribe({ error: () => undefined });
    server.expectOne(`${API}/bookings/client/7`).flush({}, { status: 401, statusText: 'x' });
    tick();
    expect(TestBed.inject(SessionService).isGuest()).toBeTrue();
    expect(navigate).toHaveBeenCalledTimes(1);
  }));

  it('garde la session sur un 403 et sur de mauvais identifiants', fakeAsync(() => {
    for (const [path, status] of [['/clients/8', 403], ['/auth/login', 401]] as const) {
      http.get(API + path).subscribe({ error: () => undefined });
      server.expectOne(API + path).flush({}, { status, statusText: 'x' });
      tick();
    }
    expect(TestBed.inject(SessionService).isAuthenticated()).toBeTrue();
  }));
});
