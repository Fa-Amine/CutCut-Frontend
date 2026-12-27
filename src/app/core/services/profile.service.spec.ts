import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ProfileService } from './profile.service';

/* Profil privé du propriétaire : GET /barbers/me, aucun identifiant dans l'URL. */
describe('ProfileService – profil privé', () => {
  let service: ProfileService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ProfileService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getBarberProfile appelle GET /barbers/me et renvoie le profil privé', () => {
    let email = '';
    service.getBarberProfile().subscribe(p => (email = p.email));
    const req = http.expectOne(r => r.url.endsWith('/barbers/me'));
    expect(req.request.method).toBe('GET');
    expect(req.request.body).toBeNull();
    req.flush({ id: 21, name: 'Pro', email: 'pro@x.test', phone: '0611111111' });
    expect(email).toBe('pro@x.test');
  });
});
