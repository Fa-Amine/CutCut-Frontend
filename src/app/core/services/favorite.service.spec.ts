import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';
import { TeamService } from './team.service';
import { BookingAuthFailure } from './booking-auth-failure';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { FAVORITE_ACTION_FAILED, FAVORITE_NOT_FOUND, FavoriteService } from './favorite.service';

/*
 * Favoris du client (web).
 * Arrière-plan : 401/403 -> liste et cache vidés, sans redirection, sans déconnexion, sans BookingAuthFailure.handle.
 * Cœur : affichage anticipé annulé en cas d'échec ; 401 -> reconnexion ; 403/404 -> message ; une requête par professionnel.
 * GET réussi (même vide) : fait foi. Changement de compte : liste vidée, réponses tardives ignorées.
 */
describe('FavoriteService (web)', () => {
  const ID = 11;
  const future = () => new Date(Date.now() + 3_600_000).toISOString();
  const listUrl = (id = ID) => (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith(`/clients/${id}/favorites`);
  const itemUrl = (method: string, barberId: number, id = ID) =>
    (r: { method: string; url: string }) => r.method === method && r.url.endsWith(`/clients/${id}/favorites/${barberId}`);
  const centre = { id: 3, name: 'Centre Lumière', shopName: null, bio: null, photoUrl: null, price: null, averageRating: 4.5, reviewCount: 2, professionalType: 'CENTRE' };
  const indep = { id: 7, name: 'Inès', shopName: 'Studio', bio: 'Coupe', photoUrl: null, price: 80, averageRating: null, reviewCount: 0, professionalType: 'INDEPENDENT' };

  let service: FavoriteService;
  let http: HttpTestingController;
  let router: Router;
  let session: SessionService;
  let team: TeamService;
  let auth: AuthService;
  let handleSpy: jasmine.Spy;

  const setAccount = (id: number, token: string, role: 'CLIENT' | 'BARBER' = 'CLIENT') => {
    session.setSession({ id, name: 'Compte ' + id, email: `c${id}@x.test`, phone: '', role } as any);
    team.session.set({ token, userId: id, expiresAt: future(), hasTeam: false });
  };

  beforeEach(() => {
    localStorage.removeItem(`fav_${ID}`);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()]
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    session = TestBed.inject(SessionService);
    team = TestBed.inject(TeamService);
    auth = TestBed.inject(AuthService);
    setAccount(ID, 'tok-A');
    spyOn(auth, 'logout').and.callFake(() => { team.session.set(null); session.clearSession(); });
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    handleSpy = spyOn(TestBed.inject(BookingAuthFailure), 'handle').and.callThrough();
    service = TestBed.inject(FavoriteService);
  });

  afterEach(() => {
    http.verify();
    localStorage.removeItem(`fav_${ID}`);
    session.clearSession();
    team.session.set(null);
  });

  function loadWith(body: unknown[]): void {
    service.loadFavorites();
    http.expectOne(listUrl()).flush(body);
  }

  it('chargement : GET avec X-Team-Token, liste et identifiants remplacés, champs publics seulement', () => {
    service.loadFavorites();
    const req = http.expectOne(listUrl());
    expect(req.request.headers.get('X-Team-Token')).toBe('tok-A');
    req.flush([centre, indep]);
    expect(service.favoriteIds()).toEqual([3, 7]);
    expect(service.favorites().map(f => f.professionalType)).toEqual(['CENTRE', 'INDEPENDENT']);
    expect(service.loadStatus()).toBe('ready');
    expect(JSON.parse(localStorage.getItem(`fav_${ID}`)!)).toEqual([3, 7]);
  });

  it('GET vide : fait foi, remplace la liste et le cache local', () => {
    localStorage.setItem(`fav_${ID}`, JSON.stringify([3, 7]));
    service.loadFavorites();
    expect(service.favoriteIds()).toEqual([3, 7]); // affichage immédiat depuis le cache
    http.expectOne(listUrl()).flush([]);
    expect(service.favoriteIds()).toEqual([]);
    expect(service.favorites()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(`fav_${ID}`)!)).toEqual([]);
  });

  for (const status of [401, 403]) {
    it(`arrière-plan ${status} : liste et cache vidés, sans redirection, déconnexion ni BookingAuthFailure.handle`, () => {
      loadWith([centre]);
      localStorage.setItem(`fav_${ID}`, JSON.stringify([3, 7]));
      service.loadFavorites();
      http.expectOne(listUrl()).flush({ message: 'refus' }, { status, statusText: 'Refus' });
      expect(service.favoriteIds()).toEqual([]);
      expect(service.favorites()).toEqual([]);
      expect(localStorage.getItem(`fav_${ID}`)).toBeNull();
      expect(service.loadStatus()).toBe(status === 401 ? 'unauthorized' : 'forbidden');
      expect(service.actionError()).toBe('');
      expect(handleSpy).not.toHaveBeenCalled();
      expect(auth.logout).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(team.session()?.token).toBe('tok-A');
    });
  }

  it('arrière-plan 500 : cache non présenté comme fiable, aucun message, aucune nouvelle tentative', () => {
    localStorage.setItem(`fav_${ID}`, JSON.stringify([3]));
    service.loadFavorites();
    http.expectOne(listUrl()).flush(null, { status: 500, statusText: 'Server Error' });
    http.expectNone(listUrl());
    expect(service.favoriteIds()).toEqual([]);
    expect(service.loadStatus()).toBe('error');
    expect(service.actionError()).toBe('');
    expect(handleSpy).not.toHaveBeenCalled();
  });

  it('compte non client : aucun GET, liste vide', () => {
    setAccount(ID, 'tok-A', 'BARBER');
    service.loadFavorites();
    http.expectNone(listUrl());
    service.toggleFavorite(3);
    http.expectNone(itemUrl('POST', 3));
    expect(service.favoriteIds()).toEqual([]);
  });

  it('cœur (ajout) : affichage anticipé, POST, puis rechargement en arrière-plan', () => {
    loadWith([]);
    service.toggleFavorite(3);
    expect(service.isFavorite()(3)).toBeTrue();
    expect(service.isPending()(3)).toBeTrue();
    const post = http.expectOne(itemUrl('POST', 3));
    expect(post.request.headers.get('X-Team-Token')).toBe('tok-A');
    post.flush(null);
    expect(service.isPending()(3)).toBeFalse();
    http.expectOne(listUrl()).flush([centre]);
    expect(service.favorites()[0].name).toBe('Centre Lumière');
  });

  it('cœur : une seule requête en vol par professionnel, second appui ignoré', () => {
    loadWith([]);
    service.toggleFavorite(3);
    service.toggleFavorite(3);
    service.toggleFavorite(3);
    http.expectOne(itemUrl('POST', 3)).flush({ message: 'x' }, { status: 500, statusText: 'Server Error' });
    http.expectNone(itemUrl('DELETE', 3));
    expect(service.isFavorite()(3)).toBeFalse();
    expect(service.actionError()).toBe(FAVORITE_ACTION_FAILED);
  });

  it('cœur (retrait) en échec : affichage anticipé annulé, favori remis dans la liste', () => {
    loadWith([centre, indep]);
    service.toggleFavorite(3);
    expect(service.isFavorite()(3)).toBeFalse();
    expect(service.favorites().map(f => f.id)).toEqual([7]);
    http.expectOne(itemUrl('DELETE', 3)).flush(null, { status: 500, statusText: 'Server Error' });
    expect(service.isFavorite()(3)).toBeTrue();
    expect(service.favorites().map(f => f.id)).toEqual([3, 7]);
  });

  it('cœur 401 : reconnexion (déconnexion puis /login), affichage anticipé annulé', () => {
    loadWith([]);
    service.toggleFavorite(3);
    http.expectOne(itemUrl('POST', 3)).flush({ message: 'Session absente' }, { status: 401, statusText: 'Unauthorized' });
    expect(handleSpy).toHaveBeenCalledTimes(1);
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], jasmine.anything());
    expect(service.favoriteIds()).toEqual([]);
  });

  it('cœur 403 : « Accès refusé. », sans déconnexion, affichage anticipé annulé', () => {
    loadWith([]);
    service.toggleFavorite(3);
    http.expectOne(itemUrl('POST', 3)).flush({ message: 'Accès refusé à ce compte client.' }, { status: 403, statusText: 'Forbidden' });
    expect(service.actionError()).toBe('Accès refusé.');
    expect(service.isFavorite()(3)).toBeFalse();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('cœur 404 : « Professionnel introuvable. », affichage anticipé annulé', () => {
    loadWith([]);
    service.toggleFavorite(42);
    http.expectOne(itemUrl('POST', 42)).flush({ message: 'Professionnel introuvable.' }, { status: 404, statusText: 'Not Found' });
    expect(service.actionError()).toBe(FAVORITE_NOT_FOUND);
    expect(service.isFavorite()(42)).toBeFalse();
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('changement de compte : liste vidée immédiatement, GET tardif de l’ancien compte ignoré', () => {
    loadWith([centre]);
    service.loadFavorites();
    const late = http.expectOne(listUrl());
    setAccount(99, 'tok-B');
    expect(service.favoriteIds()).toEqual([]);
    expect(service.favorites()).toEqual([]);
    late.flush([centre, indep]);
    expect(service.favorites()).toEqual([]);
    expect(localStorage.getItem('fav_99')).toBeNull();
  });

  it('changement de compte : 401 tardif d’une action de l’ancien compte ignoré, nouveau compte conservé', () => {
    loadWith([]);
    service.toggleFavorite(3);
    const req = http.expectOne(itemUrl('POST', 3));
    setAccount(99, 'tok-B');
    req.flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(handleSpy).not.toHaveBeenCalled();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(team.session()?.token).toBe('tok-B');
    expect(service.actionError()).toBe('');
  });

  describe('D10 : retrait ou ajout pendant un GET en cours', () => {
    afterEach(() => localStorage.removeItem('fav_99'));

    /** Favoris [3, 7] chargés, nouveau GET en vol, puis retrait du 3 (DELETE en vol). */
    function removeDuringLoad() {
      loadWith([centre, indep]);
      service.loadFavorites();
      const staleGet = http.expectOne(listUrl());
      service.toggleFavorite(3);
      const dels = http.match(itemUrl('DELETE', 3));
      expect(dels.length).toBe(1);
      expect(service.isFavorite()(3)).toBeFalse();
      return { staleGet, del: dels[0] };
    }

    it('(i) GET ancien revenu pendant le DELETE puis DELETE réussi : cœur absent à chaque étape, un seul nouveau GET', () => {
      const { staleGet, del } = removeDuringLoad();
      staleGet.flush([centre, indep]);
      expect(service.isFavorite()(3)).toBeFalse();
      expect(service.favorites().map(f => f.id)).toEqual([7]);
      expect(service.isPending()(3)).toBeTrue();
      expect(JSON.parse(localStorage.getItem(`fav_${ID}`)!)).toEqual([7]);
      del.flush(null);
      expect(service.isFavorite()(3)).toBeFalse();
      expect(service.isPending()(3)).toBeFalse();
      const reloads = http.match(listUrl());
      expect(reloads.length).toBe(1);
      reloads[0].flush([indep]);
      expect(service.isFavorite()(3)).toBeFalse();
    });

    it('(ii) DELETE réussi puis GET ancien revenu avec le favori : réponse ignorée, cœur absent', () => {
      const { staleGet, del } = removeDuringLoad();
      del.flush(null);
      const reload = http.expectOne(r => listUrl()(r) && r !== staleGet.request);
      staleGet.flush([centre, indep]);
      expect(service.isFavorite()(3)).toBeFalse();
      expect(service.favorites().map(f => f.id)).toEqual([7]);
      expect(JSON.parse(localStorage.getItem(`fav_${ID}`)!)).toEqual([7]);
      reload.flush([indep]);
      expect(service.isFavorite()(3)).toBeFalse();
    });

    it('(iii) rechargement final sans le favori : identifiants, liste et cache sans l’identifiant', () => {
      const { staleGet, del } = removeDuringLoad();
      staleGet.flush([centre, indep]);
      del.flush(null);
      http.expectOne(listUrl()).flush([indep]);
      expect(service.favoriteIds()).toEqual([7]);
      expect(service.favorites().map(f => f.id)).toEqual([7]);
      expect(JSON.parse(localStorage.getItem(`fav_${ID}`)!)).toEqual([7]);
      expect(service.loadStatus()).toBe('ready');
    });

    it('DELETE en échec 500 pendant un GET en cours : rollback, un seul DELETE, aucune nouvelle tentative', () => {
      const { staleGet, del } = removeDuringLoad();
      staleGet.flush([centre, indep]);
      del.flush(null, { status: 500, statusText: 'Server Error' });
      expect(service.isFavorite()(3)).toBeTrue();
      expect(service.favorites().map(f => f.id)).toEqual([3, 7]);
      expect(service.isPending()(3)).toBeFalse();
      expect(service.actionError()).toBe(FAVORITE_ACTION_FAILED);
      // Aucun second DELETE ni rechargement après l'échec.
      http.expectNone(itemUrl('DELETE', 3));
      http.expectNone(listUrl());
      expect(handleSpy).not.toHaveBeenCalled();
    });

    it('DELETE en échec 401 pendant un GET en cours : rollback, reconnexion une fois, un seul DELETE, aucune nouvelle tentative', () => {
      const { staleGet, del } = removeDuringLoad();
      del.flush({ message: 'Session absente' }, { status: 401, statusText: 'Unauthorized' });
      expect(handleSpy).toHaveBeenCalledTimes(1);
      expect(auth.logout).toHaveBeenCalledTimes(1);
      // Le GET ancien revient après la déconnexion : ignoré, aucune requête supplémentaire.
      staleGet.flush([centre, indep]);
      http.expectNone(listUrl());
      http.expectNone(itemUrl('DELETE', 3));
      setAccount(ID, 'tok-A');
      expect(service.isFavorite()(3)).toBeTrue();
      expect(service.isPending()(3)).toBeFalse();
    });

    it('changement de compte pendant le GET et les DELETE de l’ancien compte : nouveau compte isolé, aucun GET déclenché', () => {
      loadWith([centre, indep]);
      service.loadFavorites();
      const staleGet = http.expectOne(listUrl());
      service.toggleFavorite(3);
      service.toggleFavorite(7);
      const del3 = http.expectOne(itemUrl('DELETE', 3));
      const del7 = http.expectOne(itemUrl('DELETE', 7));
      setAccount(99, 'tok-B');
      service.loadFavorites();
      http.expectOne(listUrl(99)).flush([indep]);
      expect(service.favoriteIds()).toEqual([7]);
      staleGet.flush([centre, indep]);
      del3.flush(null);
      del7.flush({ message: 'Session absente' }, { status: 401, statusText: 'Unauthorized' });
      http.expectNone(listUrl(99));
      http.expectNone(listUrl());
      expect(service.favoriteIds()).toEqual([7]);
      expect(service.favorites().map(f => f.id)).toEqual([7]);
      expect(service.isPending()(3)).toBeFalse();
      expect(service.actionError()).toBe('');
      expect(JSON.parse(localStorage.getItem('fav_99')!)).toEqual([7]);
      expect(handleSpy).not.toHaveBeenCalled();
      expect(auth.logout).not.toHaveBeenCalled();
      expect(team.session()?.token).toBe('tok-B');
    });

    it('ajout symétrique : POST en vol, GET ancien revenu sans l’identifiant, cœur conservé', () => {
      loadWith([indep]);
      service.loadFavorites();
      const staleGet = http.expectOne(listUrl());
      service.toggleFavorite(3);
      const post = http.expectOne(itemUrl('POST', 3));
      staleGet.flush([indep]);
      expect(service.isFavorite()(3)).toBeTrue();
      expect(service.isPending()(3)).toBeTrue();
      expect(JSON.parse(localStorage.getItem(`fav_${ID}`)!)).toEqual([7, 3]);
      post.flush(null);
      http.expectOne(listUrl()).flush([centre, indep]);
      expect(service.favoriteIds()).toEqual([3, 7]);
    });

    const nine = { id: 9, name: 'Nour', shopName: null, bio: null, photoUrl: null, price: 50, averageRating: null, reviewCount: 0, professionalType: 'INDEPENDENT' };
    const anyWrite = (r: { method: string }) => r.method !== 'GET';
    const cache = () => JSON.parse(localStorage.getItem(`fav_${ID}`)!);

    it('deux favoris différents modifiés simultanément : GET intermédiaire fusionné, un DELETE et un POST seulement', () => {
      loadWith([centre, indep]);
      service.toggleFavorite(3);
      service.toggleFavorite(9);
      const dels = http.match(itemUrl('DELETE', 3));
      const posts = http.match(itemUrl('POST', 9));
      expect(dels.length).toBe(1);
      expect(posts.length).toBe(1);
      expect(service.favoriteIds()).toEqual([7, 9]);
      expect(service.isPending()(3)).toBeTrue();
      expect(service.isPending()(9)).toBeTrue();

      // Succès du retrait : rechargement lancé pendant que l'ajout est encore en vol.
      dels[0].flush(null);
      expect(service.isPending()(3)).toBeFalse();
      expect(cache()).toEqual([7, 9]);
      http.expectOne(listUrl()).flush([indep]);
      expect(service.favoriteIds()).toEqual([7, 9]);
      expect(service.isFavorite()(3)).toBeFalse();
      expect(service.isFavorite()(9)).toBeTrue();
      expect(service.isPending()(9)).toBeTrue();
      expect(service.favorites().map(f => f.id)).toEqual([7]);
      expect(cache()).toEqual([7, 9]);

      // Succès de l'ajout : rechargement final.
      posts[0].flush(null);
      http.expectOne(listUrl()).flush([indep, nine]);
      expect(service.favoriteIds()).toEqual([7, 9]);
      expect(service.favorites().map(f => f.id)).toEqual([7, 9]);
      expect(service.isPending()(9)).toBeFalse();
      expect(cache()).toEqual([7, 9]);
      expect(service.loadStatus()).toBe('ready');
      expect(service.actionError()).toBe('');
      http.expectNone(anyWrite);
      http.expectNone(listUrl());
    });

    it('retrait puis ajout du même favori avant la fin du rechargement : cœur présent, un DELETE et un POST au total', () => {
      loadWith([centre, indep]);
      service.toggleFavorite(3);
      const dels = http.match(itemUrl('DELETE', 3));
      expect(dels.length).toBe(1);
      dels[0].flush(null);
      const reload = http.expectOne(listUrl());
      expect(cache()).toEqual([7]);

      // L'utilisateur remet le favori avant la réponse du rechargement.
      service.toggleFavorite(3);
      const posts = http.match(itemUrl('POST', 3));
      expect(posts.length).toBe(1);
      expect(service.isFavorite()(3)).toBeTrue();
      expect(service.isPending()(3)).toBeTrue();

      // Le rechargement revient sans le favori (antérieur au POST) : le cœur reste présent.
      reload.flush([indep]);
      expect(service.isFavorite()(3)).toBeTrue();
      expect(service.favoriteIds()).toEqual([7, 3]);
      expect(cache()).toEqual([7, 3]);

      posts[0].flush(null);
      expect(service.isPending()(3)).toBeFalse();
      http.expectOne(listUrl()).flush([centre, indep]);
      expect(service.favoriteIds()).toEqual([3, 7]);
      expect(service.favorites().map(f => f.id)).toEqual([3, 7]);
      expect(cache()).toEqual([3, 7]);
      expect(service.actionError()).toBe('');
      http.expectNone(anyWrite);
      http.expectNone(listUrl());
    });

    it('relecture du cache pendant le retrait du dernier favori : cœur jamais réaffiché, liste et cache vides', () => {
      loadWith([centre]);
      expect(cache()).toEqual([3]);
      // Retrait anticipé : identifiants vides, cache encore à [3] pendant le DELETE.
      service.toggleFavorite(3);
      const dels = http.match(itemUrl('DELETE', 3));
      expect(dels.length).toBe(1);
      expect(service.favoriteIds()).toEqual([]);
      expect(cache()).toEqual([3]);

      // Chargement en arrière-plan pendant le DELETE : le cache n'est pas relu pour l'identifiant en retrait.
      service.loadFavorites();
      const staleGet = http.expectOne(listUrl());
      expect(service.isFavorite()(3)).toBeFalse();
      expect(service.favoriteIds()).toEqual([]);
      staleGet.flush([centre]);
      expect(service.isFavorite()(3)).toBeFalse();
      expect(service.favorites()).toEqual([]);
      expect(cache()).toEqual([]);

      dels[0].flush(null);
      expect(service.isFavorite()(3)).toBeFalse();
      http.expectOne(listUrl()).flush([]);
      expect(service.favoriteIds()).toEqual([]);
      expect(service.favorites()).toEqual([]);
      expect(cache()).toEqual([]);
      expect(service.isPending()(3)).toBeFalse();
      expect(service.loadStatus()).toBe('ready');
      http.expectNone(anyWrite);
      http.expectNone(listUrl());
    });
  });
});
