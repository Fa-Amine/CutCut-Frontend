import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AuthService } from '../../../core/services/auth.service';
import { SessionService } from '../../../core/services/session.service';
import { TeamService } from '../../../core/services/team.service';
import { authInterceptor } from '../../../core/interceptors/auth.interceptor';
import { HomeComponent } from './home.component';

/*
 * Favoris de l'accueil (web) : badge « Centre de beauté » seulement pour professionalType "CENTRE",
 * aucun badge « indépendant » ; chargement en arrière-plan refusé (401) sans redirection ni message.
 */
describe('HomeComponent – favoris', () => {
  const ID = 11;
  const future = () => new Date(Date.now() + 3_600_000).toISOString();
  const isBarbers = (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith('/barbers');
  const isFavs = (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith(`/clients/${ID}/favorites`);
  const favs = [
    { id: 3, name: 'Centre Lumière', professionalType: 'CENTRE' },
    { id: 7, name: 'Inès', shopName: 'Studio', price: 80, professionalType: 'INDEPENDENT' },
    { id: 9, name: 'Ancien profil', professionalType: null }
  ];

  let fixture: ComponentFixture<HomeComponent>;
  let http: HttpTestingController;
  let router: Router;
  let session: SessionService;
  let team: TeamService;
  let auth: AuthService;
  const el = (): HTMLElement => fixture.nativeElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [provideRouter([]), provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideNoopAnimations()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    session = TestBed.inject(SessionService);
    team = TestBed.inject(TeamService);
    auth = TestBed.inject(AuthService);
    session.setSession({ id: ID, name: 'Client', email: 'c@x.test', phone: '', role: 'CLIENT' } as any);
    team.session.set({ token: 'tok-A', userId: ID, expiresAt: future(), hasTeam: false });
    spyOn(auth, 'logout').and.callThrough();
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    http.expectOne(isBarbers).flush([]);
  });

  afterEach(() => {
    http.verify();
    localStorage.removeItem(`fav_${ID}`);
    session.clearSession();
    team.session.set(null);
  });

  it('badge « Centre de beauté » seulement sur le centre, aucun badge indépendant', () => {
    http.expectOne(isFavs).flush(favs);
    fixture.detectChanges();
    const cards = Array.from(el().querySelectorAll('.modern-barber-card'));
    expect(cards.length).toBe(3);
    const badges = cards.map(card => card.querySelector('.directory-kind')?.textContent?.trim() ?? '');
    expect(badges).toEqual(['Centre de beauté', '', '']);
    expect(el().textContent).not.toContain('Indépendant');
    const heart = cards[0].querySelector<HTMLButtonElement>('.fav-btn-home')!;
    expect(heart.getAttribute('aria-label')).toContain('Centre Lumière');
  });

  it('cœur : désactivé pendant la requête, une seule requête', () => {
    http.expectOne(isFavs).flush(favs);
    fixture.detectChanges();
    const heart = el().querySelector<HTMLButtonElement>('.fav-btn-home')!;
    heart.click();
    fixture.detectChanges();
    heart.click();
    const del = http.match(r => r.method === 'DELETE');
    expect(del.length).toBe(1);
    del[0].flush({ message: 'x' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(el().querySelector('.fav-feedback')?.textContent?.trim()).toBe('Accès refusé.');
    expect(el().querySelector('.fav-feedback')?.getAttribute('role')).toBe('alert');
    expect(el().querySelectorAll('.modern-barber-card').length).toBe(3);
  });

  it('arrière-plan 401 : section masquée, aucune redirection, aucune déconnexion, aucun message', () => {
    http.expectOne(isFavs).flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(el().querySelectorAll('.modern-barber-card').length).toBe(0);
    expect(el().querySelector('.fav-feedback')?.textContent?.trim()).toBe('');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(auth.logout).not.toHaveBeenCalled();
  });
});
