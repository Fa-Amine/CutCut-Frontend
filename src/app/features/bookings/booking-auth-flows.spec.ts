import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { SessionService } from '../../core/services/session.service';
import { TeamService } from '../../core/services/team.service';
import { BOOKING_ACCESS_DENIED } from '../../core/services/booking-auth-failure';
import { BarberBookingsComponent } from '../barber/barber-bookings/barber-bookings.component';
import { MyBookingsComponent } from './my-bookings/my-bookings.component';
import { DashboardComponent } from '../barber/dashboard/dashboard.component';

const future = () => new Date(Date.now() + 3_600_000).toISOString();
const isBooking = (url: string) => /\/bookings(\/|$)/.test(url);

describe('Réservations web : refus 401/403', () => {
  let http: HttpTestingController;
  let session: SessionService;
  let team: TeamService;
  let router: Router;
  let navigate: jasmine.Spy;

  function signIn(id: number, role: 'CLIENT' | 'BARBER', token: string): void {
    session.setSession({ id, name: 'U' + id, email: `u${id}@x.test`, phone: '', role });
    team.session.set({ token, userId: id, expiresAt: future(), hasTeam: false });
  }
  function bookingRequests() { return http.match(r => isBooking(r.url)); }
  function dropTeamLogout() { http.match(r => r.url.endsWith('/team/auth/logout')); }

  beforeEach(() => {
    localStorage.removeItem('auth_user');
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), MessageService]
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    team = TestBed.inject(TeamService);
    router = TestBed.inject(Router);
    navigate = spyOn(router, 'navigate').and.resolveTo(true);
  });
  afterEach(() => { session.clearSession(); team.session.set(null); });

  describe('professionnel (BarberBookingsComponent)', () => {
    function open(): BarberBookingsComponent {
      signIn(1, 'BARBER', 'tok-P1');
      spyOnProperty(router, 'url', 'get').and.returnValue('/barber/bookings');
      const component = TestBed.createComponent(BarberBookingsComponent).componentInstance;
      http.expectOne(r => r.url.endsWith('/bookings/barber/1')).flush([]);
      return component;
    }

    it('401 sur accept : déconnexion locale, reconnexion vers /barber/bookings, aucune seconde requête', () => {
      const component = open();
      component.acceptBooking(5);
      http.expectOne(r => r.url.endsWith('/bookings/5/accept'))
        .flush({ message: 'Session absente ou expirée : reconnectez-vous pour gérer vos réservations.' }, { status: 401, statusText: 'Unauthorized' });
      expect(session.isAuthenticated()).toBeFalse();
      expect(localStorage.getItem('auth_user')).toBeNull();
      expect(team.session()).toBeNull();
      expect(navigate).toHaveBeenCalledOnceWith(['/login'], { queryParams: { redirect: '/barber/bookings' } });
      dropTeamLogout();
      expect(bookingRequests().length).toBe(0);
      http.verify();
    });

    it('401 tardif après changement de compte : aucune déconnexion du nouveau compte', () => {
      const component = open();
      component.completeBooking(6);
      const pending = http.expectOne(r => r.url.endsWith('/bookings/6/complete'));
      signIn(2, 'BARBER', 'tok-P2');
      pending.flush({}, { status: 401, statusText: 'Unauthorized' });
      expect(session.userId()).toBe(2);
      expect(team.session()?.token).toBe('tok-P2');
      expect(navigate).not.toHaveBeenCalled();
      expect(bookingRequests().length).toBe(0);
    });

    it('403 sur reject : message court, ni déconnexion ni navigation', () => {
      const component = open();
      component.rejectBooking(7, { status: 'PENDING' } as any);
      http.expectOne(r => r.url.endsWith('/bookings/7/reject'))
        .flush({ message: 'Utilisez le tableau de bord Équipe pour cette action.' }, { status: 403, statusText: 'Forbidden' });
      expect(component.errorMessage()).toBe('Utilisez le tableau de bord Équipe pour cette action.');
      expect(session.userId()).toBe(1);
      expect(team.session()?.token).toBe('tok-P1');
      expect(navigate).not.toHaveBeenCalled();
      expect(bookingRequests().length).toBe(0);
    });

    it('404 générique sur accept : message affiché, ni déconnexion ni navigation', () => {
      const component = open();
      component.acceptBooking(9);
      http.expectOne(r => r.url.endsWith('/bookings/9/accept'))
        .flush({ message: 'Réservation introuvable.' }, { status: 404, statusText: 'Not Found' });
      expect(component.errorMessage()).toBe('Réservation introuvable.');
      expect(session.userId()).toBe(1);
      expect(team.session()?.token).toBe('tok-P1');
      expect(navigate).not.toHaveBeenCalled();
      expect(bookingRequests().length).toBe(0);
    });

    it('403 avec message inconnu sur cancel-by-barber : « Accès refusé »', () => {
      const component = open();
      component.rejectBooking(8, { status: 'CONFIRMED' } as any);
      http.expectOne(r => r.url.endsWith('/bookings/8/cancel-by-barber'))
        .flush({ message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
      expect(component.errorMessage()).toBe(BOOKING_ACCESS_DENIED);
      expect(session.isAuthenticated()).toBeTrue();
    });
  });

  describe('client (MyBookingsComponent)', () => {
    it('401 au chargement : déconnexion et connexion sans retour (route /bookings hors liste autorisée)', () => {
      signIn(10, 'CLIENT', 'tok-C1');
      spyOnProperty(router, 'url', 'get').and.returnValue('/bookings');
      TestBed.createComponent(MyBookingsComponent);
      http.expectOne(r => r.url.endsWith('/bookings/client/10')).flush({}, { status: 401, statusText: 'Unauthorized' });
      expect(session.isAuthenticated()).toBeFalse();
      expect(navigate).toHaveBeenCalledOnceWith(['/login'], {});
      dropTeamLogout();
      expect(bookingRequests().length).toBe(0);
    });

    it('403 sur annulation : message, session conservée', () => {
      signIn(10, 'CLIENT', 'tok-C1');
      const component = TestBed.createComponent(MyBookingsComponent).componentInstance;
      http.expectOne(r => r.url.endsWith('/bookings/client/10')).flush([]);
      component.cancelBooking(99);
      http.expectOne(r => r.url.endsWith('/bookings/99/cancel'))
        .flush({ message: 'Action réservée au client de la réservation.' }, { status: 403, statusText: 'Forbidden' });
      expect(component.errorMessage()).toBe('Action réservée au client de la réservation.');
      expect(session.userId()).toBe(10);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('404 générique sur annulation (absente ou d\'un autre compte) : message affiché, session conservée, aucune navigation', () => {
      signIn(10, 'CLIENT', 'tok-C1');
      const component = TestBed.createComponent(MyBookingsComponent).componentInstance;
      http.expectOne(r => r.url.endsWith('/bookings/client/10')).flush([]);
      component.cancelBooking(404);
      http.expectOne(r => r.url.endsWith('/bookings/404/cancel'))
        .flush({ message: 'Réservation introuvable.' }, { status: 404, statusText: 'Not Found' });
      expect(component.errorMessage()).toBe('Réservation introuvable.');
      expect(session.userId()).toBe(10);
      expect(team.session()?.token).toBe('tok-C1');
      expect(navigate).not.toHaveBeenCalled();
      expect(bookingRequests().length).toBe(0);
    });
  });

  describe('appel de fond (DashboardComponent)', () => {
    it('401 sur GET /barber : état neutre, ni déconnexion ni navigation', () => {
      signIn(1, 'BARBER', 'tok-P1');
      const component = TestBed.createComponent(DashboardComponent).componentInstance;
      http.expectOne(r => r.url.endsWith('/barbers/1/dashboard')).flush({});
      http.expectOne(r => r.url.endsWith('/bookings/barber/1')).flush({}, { status: 401, statusText: 'Unauthorized' });
      http.match(r => r.url.includes('/wallet/transactions'));
      expect(component.recentBookings()).toEqual([]);
      expect(session.userId()).toBe(1);
      expect(navigate).not.toHaveBeenCalled();
      expect(bookingRequests().length).toBe(0);
    });
  });
});
