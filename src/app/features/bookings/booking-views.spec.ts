import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { SessionService } from '../../core/services/session.service';
import { TeamService } from '../../core/services/team.service';
import { BookingService } from '../../core/services/booking.service';
import { ClientBooking, ProfessionalBooking } from '../../core/models/booking.models';
import { MyBookingsComponent } from './my-bookings/my-bookings.component';
import { BarberBookingsComponent } from '../barber/barber-bookings/barber-bookings.component';
import { DashboardComponent } from '../barber/dashboard/dashboard.component';

/*
 * Vues explicites /api/bookings : fixtures strictement conformes au contrat (aucune clé en plus).
 * barber = null / client = null : compte supprimé, cas normal.
 */
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

const CLIENT_KEYS = ['barber', 'createdAt', 'id', 'servicePrice', 'services', 'slot', 'status'];
const PRO_KEYS = ['client', 'commissionAmount', 'confirmedAt', 'createdAt', 'id', 'servicePrice', 'services', 'slot', 'status'];

function clientBooking(over: Partial<ClientBooking> = {}): ClientBooking {
  return {
    id: 1,
    status: 'PENDING',
    createdAt: inHours(-2),
    servicePrice: 120,
    slot: { id: 11, startTime: inHours(5), endTime: inHours(6) },
    services: [{ id: 21, name: 'Coupe', price: 120 }],
    barber: { id: 31, name: 'Sara Pro', shopName: 'Studio S', photoUrl: null },
    ...over,
  };
}

function proBooking(over: Partial<ProfessionalBooking> = {}): ProfessionalBooking {
  return {
    id: 2,
    status: 'CONFIRMED',
    createdAt: inHours(-2),
    confirmedAt: inHours(-1),
    servicePrice: 150,
    commissionAmount: 15,
    slot: { id: 12, startTime: inHours(5), endTime: inHours(6) },
    services: [],
    client: { id: 41, name: 'Ali Client', phone: '0600000000' },
    ...over,
  };
}

describe('Vues de réservation (web)', () => {
  let http: HttpTestingController;
  let session: SessionService;

  beforeEach(() => {
    localStorage.removeItem('auth_user');
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), MessageService]
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
  });
  afterEach(() => { session.clearSession(); TestBed.inject(TeamService).session.set(null); });

  function signIn(id: number, role: 'CLIENT' | 'BARBER'): void {
    session.setSession({ id, name: 'U' + id, email: `u${id}@x.test`, phone: '', role });
  }

  it('typage : chaque route renvoie la vue attendue, clés strictement conformes au contrat', () => {
    signIn(10, 'CLIENT');
    const api = TestBed.inject(BookingService);
    let clientView: ClientBooking[] = [];
    let proView: ProfessionalBooking | null = null;
    api.getClientBookings(10).subscribe(v => clientView = v);
    api.acceptBooking(2).subscribe(v => proView = v);
    http.expectOne(r => r.url.endsWith('/bookings/client/10')).flush([clientBooking()]);
    http.expectOne(r => r.url.endsWith('/bookings/2/accept')).flush(proBooking());
    expect(Object.keys(clientView[0]).sort()).toEqual(CLIENT_KEYS);
    expect(Object.keys(clientView[0].slot).sort()).toEqual(['endTime', 'id', 'startTime']);
    expect(Object.keys(clientView[0].services[0]).sort()).toEqual(['id', 'name', 'price']);
    expect(Object.keys(clientView[0].barber!).sort()).toEqual(['id', 'name', 'photoUrl', 'shopName']);
    expect(Object.keys(proView!).sort()).toEqual(PRO_KEYS);
    expect(Object.keys(proView!.client!).sort()).toEqual(['id', 'name', 'phone']);
  });

  describe('client (MyBookingsComponent)', () => {
    function render(items: ClientBooking[]) {
      signIn(10, 'CLIENT');
      const fixture = TestBed.createComponent(MyBookingsComponent);
      fixture.detectChanges();
      http.expectOne(r => r.url.endsWith('/bookings/client/10')).flush(items);
      http.match(r => r.url.includes('/reviews'));
      fixture.detectChanges();
      return fixture;
    }

    it('professionnel présent : nom, enseigne et statut affichés', () => {
      const el: HTMLElement = render([clientBooking()]).nativeElement;
      expect(el.textContent).toContain('Sara Pro');
      expect(el.textContent).toContain('Studio S');
      expect(el.textContent).not.toContain('Professionnel supprimé');
    });

    it('professionnel supprimé (barber = null) : libellé affiché, aucune erreur, aucune action d\'avis', () => {
      const fixture = render([
        clientBooking({ id: 1, barber: null }),
        clientBooking({ id: 2, barber: null, status: 'COMPLETED', slot: { id: 13, startTime: inHours(-5), endTime: inHours(-4) } }),
      ]);
      const el: HTMLElement = fixture.nativeElement;
      expect(fixture.componentInstance.errorMessage()).toBe('');
      expect(el.querySelectorAll('h3.deleted-account').length).toBe(2);
      expect(el.textContent).toContain('Professionnel supprimé');
      expect(el.querySelector('img.booking-photo')).toBeNull();
      expect(el.textContent).not.toContain('Laisser un avis');
    });

    it('réservation terminée avec professionnel présent : action d\'avis disponible si aucun avis n\'existe', () => {
      signIn(10, 'CLIENT');
      const fixture = TestBed.createComponent(MyBookingsComponent);
      fixture.detectChanges();
      http.expectOne(r => r.url.endsWith('/bookings/client/10'))
        .flush([clientBooking({ status: 'COMPLETED', slot: { id: 13, startTime: inHours(-5), endTime: inHours(-4) } })]);
      http.expectOne(r => r.url.endsWith('/reviews/booking/1/exists')).flush(false);
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('Laisser un avis');
    });
  });

  describe('professionnel (BarberBookingsComponent)', () => {
    function render(items: ProfessionalBooking[]) {
      signIn(1, 'BARBER');
      const fixture = TestBed.createComponent(BarberBookingsComponent);
      fixture.detectChanges();
      http.expectOne(r => r.url.endsWith('/bookings/barber/1')).flush(items);
      fixture.detectChanges();
      return fixture;
    }

    it('client présent : nom et lien tel: affichés', () => {
      const fixture = render([proBooking()]);
      const el: HTMLElement = fixture.nativeElement;
      expect(el.textContent).toContain('Ali Client');
      expect(el.querySelector('a[href="tel:0600000000"]')).not.toBeNull();
      fixture.destroy();
    });

    it('client supprimé (client = null) : libellé affiché, aucun lien tel:, aucune erreur', () => {
      const fixture = render([proBooking({ client: null })]);
      const el: HTMLElement = fixture.nativeElement;
      expect(fixture.componentInstance.errorMessage()).toBe('');
      expect(el.querySelector('h3.deleted-account')?.textContent).toContain('Client supprimé');
      expect(el.querySelector('a[href^="tel:"]')).toBeNull();
      fixture.destroy();
    });
  });

  describe('tableau de bord (DashboardComponent)', () => {
    it('client supprimé dans les prochains rendez-vous : libellé affiché sans erreur', () => {
      signIn(1, 'BARBER');
      const fixture = TestBed.createComponent(DashboardComponent);
      http.match(() => true);
      const component = fixture.componentInstance;
      component.dashboard.set({ totalBookings: 1, completedBookings: 0, currentBalance: 0, totalCommission: 0 });
      component.recentBookings.set([proBooking({ client: null }), proBooking({ id: 3, client: { id: 42, name: 'Nadia', phone: null } })]);
      component.isLoading.set(false);
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('.booking-info strong.deleted-account')?.textContent).toContain('Client supprimé');
      expect(el.textContent).toContain('Nadia');
    });
  });
});
