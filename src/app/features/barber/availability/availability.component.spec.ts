import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AuthService } from '../../../core/services/auth.service';
import { SessionService } from '../../../core/services/session.service';
import { TeamService } from '../../../core/services/team.service';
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
