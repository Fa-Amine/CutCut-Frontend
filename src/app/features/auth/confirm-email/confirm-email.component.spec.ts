import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { ConfirmEmailComponent, safeNext } from './confirm-email.component';

describe('Confirmation de l’e-mail', () => {
  const url = environment.apiBaseUrl + '/account/';
  let http: HttpTestingController;

  function open(emailVerified = false) {
    TestBed.configureTestingModule({ imports: [ConfirmEmailComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    const page = TestBed.createComponent(ConfirmEmailComponent).componentInstance;
    http.expectOne(url + 'security').flush({ email: 'a@b.ma', emailVerified, hasPassword: true, googleLinked: false });
    return page;
  }
  afterEach(() => http?.verify());

  it('envoie un code, impose une minute avant le suivant, puis confirme', () => {
    const page = open();
    page.send();
    http.expectOne(url + 'email/send').flush(null);
    expect(page.timer.seconds()).toBe(60);
    page.send();
    http.expectNone(url + 'email/send');
    page.code = '12a456'; page.confirm();
    http.expectNone(url + 'email/confirm');
    page.code = '123456'; page.confirm();
    http.expectOne(url + 'email/confirm').flush(null);
    expect(page.done()).toBeTrue();
  });

  it('un code refusé vide le champ et affiche le message du serveur', () => {
    const page = open();
    page.code = '123456'; page.confirm();
    http.expectOne(url + 'email/confirm').flush({ message: 'Code invalide' }, { status: 400, statusText: 'x' });
    expect(page.error()).toBe('Code invalide');
    expect(page.code).toBe('');
  });

  it('une panne d’envoi permet de réessayer aussitôt', () => {
    const page = open();
    page.send();
    http.expectOne(url + 'email/send').flush({ message: 'Panne' }, { status: 503, statusText: 'x' });
    expect(page.sent()).toBeFalse();
    expect(page.timer.seconds()).toBe(0);
  });

  it('n’ouvre ensuite que des pages internes', () => {
    open(true);
    for (const bad of [null, '//evil.com', 'https://evil.com', '/\\evil', '/a?next=//x']) expect(safeNext(bad)).toBe('/');
    expect(safeNext('/barber/profile')).toBe('/barber/profile');
  });
});
