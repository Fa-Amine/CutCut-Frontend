import { TestBed } from '@angular/core/testing';
import { SessionService, TOKEN_KEY, USER_KEY } from './session.service';
import { TOKEN, storeSession } from '../../testing/session';

describe('SessionService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());
  const create = () => TestBed.inject(SessionService);
  const response = { id: 7, name: 'A', email: 'a@a.ma', phone: '06', role: 'CLIENT' as const };

  it('restaure une session complète', () => {
    storeSession('BARBER');
    const session = create();
    expect(session.isBarber()).toBeTrue();
    expect(session.token()).toBe(TOKEN);
  });

  it('ignore et efface un ancien profil sans jeton', () => {
    localStorage.setItem(USER_KEY, JSON.stringify({ ...response, role: 'ADMIN' }));
    expect(create().isGuest()).toBeTrue();
    expect(localStorage.getItem(USER_KEY)).toBeNull();
  });

  it('refuse une réponse sans jeton valide', () => {
    const session = create();
    expect(session.open(response)).toBeFalse();
    expect(session.open({ ...response, homeServiceToken: 'court' })).toBeFalse();
    expect(session.isAuthenticated()).toBeFalse();
  });

  it('ne range pas le jeton dans le profil et efface tout à la fermeture', () => {
    const session = create();
    expect(session.open({ ...response, homeServiceToken: TOKEN })).toBeTrue();
    expect(localStorage.getItem(USER_KEY)).not.toContain(TOKEN);
    session.clear();
    expect(session.isGuest()).toBeTrue();
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('suit la déconnexion faite dans un autre onglet', () => {
    storeSession('CLIENT');
    const session = create();
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(session.isGuest()).toBeTrue();
  });
});
