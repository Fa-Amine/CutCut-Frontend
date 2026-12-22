import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { GoogleIdentityService } from '../../../core/services/google-identity.service';
import { SessionService } from '../../../core/services/session.service';
import { GoogleSignInComponent } from './google-sign-in.component';

const API = environment.apiBaseUrl;
const SESSION = { id: 7, name: 'Sara', email: 's@gmail.com', phone: '06', role: 'CLIENT', homeServiceToken: 'a'.repeat(43) };

describe('Connexion avec Google', () => {
  let http: HttpTestingController;
  let router: Router;
  let answer: (credential: { credential: string }) => void;
  let drawn: number;

  async function create(googleClientId = 'web.test') {
    localStorage.clear();
    drawn = 0;
    TestBed.configureTestingModule({ imports: [GoogleSignInComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(TestBed.inject(GoogleIdentityService), 'load').and.resolveTo({
      initialize: options => { answer = options.callback; }, renderButton: () => { drawn++; },
    });
    const fixture = TestBed.createComponent(GoogleSignInComponent);
    fixture.detectChanges();
    http.expectOne(API + '/public/auth-config').flush({ googleClientId, emailEnabled: false });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  afterEach(() => { http.verify(); localStorage.clear(); });

  it('sans configuration : ni bouton, ni appel à Google', async () => {
    const fixture = await create('');
    expect(TestBed.inject(GoogleIdentityService).load).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.or')).toBeNull();
  });

  it('compte existant : ouvre la session et la page d’accueil', async () => {
    await create();
    expect(drawn).toBe(1);
    answer({ credential: 'jeton' });
    const request = http.expectOne(API + '/auth/google');
    expect(request.request.body).toEqual({ credential: 'jeton' });
    request.flush({ ...SESSION, passwordRemoved: false });
    expect(TestBed.inject(SessionService).token()).toBe(SESSION.homeServiceToken);
    expect(localStorage.getItem('auth_user')).not.toContain('passwordRemoved');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/', { replaceUrl: true });
  });

  it('nouvelle personne : demande le téléphone, sans ouvrir de session', async () => {
    await create();
    answer({ credential: 'jeton' });
    http.expectOne(API + '/auth/google').flush({ needsRegistration: true, name: 'Sara', email: 's@gmail.com' });
    expect(TestBed.inject(GoogleIdentityService).pending).toEqual({ credential: 'jeton', name: 'Sara', email: 's@gmail.com' });
    expect(TestBed.inject(SessionService).isAuthenticated()).toBeFalse();
    expect(router.navigate).toHaveBeenCalledWith(['/google-signup'], { queryParamsHandling: 'preserve' });
  });

  it('ancien mot de passe annulé : l’explique avant de continuer', async () => {
    const fixture = await create();
    answer({ credential: 'jeton' });
    http.expectOne(API + '/auth/google').flush({ ...SESSION, passwordRemoved: true });
    fixture.detectChanges();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    fixture.nativeElement.querySelector('.notice button').click();
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/', { replaceUrl: true });
  });

  it('refus du serveur : message remis à la page', async () => {
    const fixture = await create();
    const messages: string[] = [];
    fixture.componentInstance.failed.subscribe(message => messages.push(message));
    answer({ credential: 'jeton' });
    http.expectOne(API + '/auth/google').flush({ message: 'Compte existant' }, { status: 409, statusText: 'x' });
    expect(messages).toEqual(['', 'Compte existant']);
  });
});
