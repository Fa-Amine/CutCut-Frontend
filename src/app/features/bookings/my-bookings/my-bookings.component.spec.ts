import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { MyBookingsComponent } from './my-bookings.component';
import { SessionService } from '../../../core/services/session.service';
import { TeamService } from '../../../core/services/team.service';
import { BookingAuthFailure } from '../../../core/services/booking-auth-failure';
import { ClientBooking } from '../../../core/models/booking.models';

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

function booking(over: Partial<ClientBooking> = {}): ClientBooking {
  return {
    id: 7,
    status: 'COMPLETED',
    createdAt: inHours(-30),
    servicePrice: 120,
    slot: { id: 11, startTime: inHours(-5), endTime: inHours(-4) },
    services: [{ id: 21, name: 'Coupe', price: 120 }],
    barber: { id: 31, name: 'Sara Pro', shopName: 'Studio S', photoUrl: null },
    ...over,
  };
}

describe('MyBookingsComponent', () => {
  let http: HttpTestingController;
  let session: SessionService;

  beforeEach(async () => {
    localStorage.removeItem('auth_user');
    await TestBed.configureTestingModule({
      imports: [MyBookingsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    session.setSession({ id: 10, name: 'Client', email: 'c10@x.test', phone: '', role: 'CLIENT' });
  });

  afterEach(() => { session.clearSession(); TestBed.inject(TeamService).session.set(null); });

  function render(items: ClientBooking[], exists: Record<number, boolean> = {}): ComponentFixture<MyBookingsComponent> {
    const fixture = TestBed.createComponent(MyBookingsComponent);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/bookings/client/10')).flush(items);
    for (const [id, value] of Object.entries(exists)) {
      http.expectOne(r => r.url.endsWith(`/reviews/booking/${id}/exists`)).flush(value);
    }
    fixture.detectChanges();
    return fixture;
  }

  const text = (f: ComponentFixture<MyBookingsComponent>) => (f.nativeElement as HTMLElement).textContent ?? '';
  const leaveButton = (f: ComponentFixture<MyBookingsComponent>) =>
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.leave-review-btn');

  function openAndSubmit(fixture: ComponentFixture<MyBookingsComponent>, comment = 'Très bien') {
    leaveButton(fixture)!.click();
    fixture.detectChanges();
    fixture.componentInstance.reviewStars.set(4);
    fixture.componentInstance.reviewComment.set(comment);
    fixture.componentInstance.submitReview(7);
    fixture.detectChanges();
  }

  it('bouton visible seulement pour COMPLETED + /exists = false', () => {
    const fixture = render([booking()], { 7: false });
    expect(leaveButton(fixture)).not.toBeNull();
  });

  it('aucun bouton tant que /exists n\'a pas répondu, ni si un avis existe', () => {
    const fixture = TestBed.createComponent(MyBookingsComponent);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/bookings/client/10')).flush([booking()]);
    fixture.detectChanges();
    expect(leaveButton(fixture)).toBeNull();
    http.expectOne(r => r.url.endsWith('/reviews/booking/7/exists')).flush(true);
    fixture.detectChanges();
    expect(leaveButton(fixture)).toBeNull();
    expect(text(fixture)).toContain('Avis envoyé');
  });

  it('CONFIRMED dont le créneau est passé : aucun bouton et aucun appel /exists', () => {
    const fixture = render([booking({ status: 'CONFIRMED' })]);
    http.expectNone(r => r.url.includes('/reviews'));
    expect(leaveButton(fixture)).toBeNull();
  });

  it('POST envoie seulement bookingId, stars et comment (ni clientId ni barberId)', () => {
    const fixture = render([booking()], { 7: false });
    openAndSubmit(fixture);
    const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/reviews'));
    expect(req.request.body).toEqual({ bookingId: 7, stars: 4, comment: 'Très bien' });
    expect(Object.keys(req.request.body).sort()).toEqual(['bookingId', 'comment', 'stars']);
    req.flush({ id: 1, stars: 4, comment: 'Très bien', createdAt: '2026-12-01T10:00:00', client: { name: 'Karim B.' } });
    fixture.detectChanges();
    expect(leaveButton(fixture)).toBeNull();
    expect(text(fixture)).toContain('Avis envoyé');
  });

  it('pas de double envoi pendant la requête', () => {
    const fixture = render([booking()], { 7: false });
    openAndSubmit(fixture);
    fixture.componentInstance.submitReview(7);
    const send = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.send-review-btn');
    expect(send?.disabled).toBeTrue();
    expect(http.match(r => r.method === 'POST' && r.url.endsWith('/reviews')).length).toBe(1);
  });

  it('409 « existe déjà » : le bouton disparaît pour cette réservation', () => {
    const fixture = render([booking()], { 7: false });
    openAndSubmit(fixture);
    http.expectOne(r => r.method === 'POST').flush(
      { message: 'Un avis existe déjà pour cette réservation.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(leaveButton(fixture)).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('form.review-form')).toBeNull();
  });

  it('autre erreur : message près du formulaire, liste des réservations à venir conservée', () => {
    const upcoming = booking({ id: 8, status: 'PENDING', slot: { id: 12, startTime: inHours(5), endTime: inHours(6) } });
    const fixture = render([booking(), upcoming], { 7: false });
    openAndSubmit(fixture);
    http.expectOne(r => r.method === 'POST').flush(
      { message: 'Un avis n\'est possible qu\'après une prestation clôturée.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const form = el.querySelector('form.review-form');
    expect(form?.querySelector('.review-error')?.textContent).toContain('Un avis n\'est possible qu\'après une prestation clôturée.');
    expect(fixture.componentInstance.errorMessage()).toBe('');
    expect(el.querySelector('app-error-alert')).toBeNull();
    expect(el.querySelectorAll('.reservation-card:not(.past-card)').length).toBe(1);
    expect(leaveButton(fixture)).toBeNull(); // formulaire toujours ouvert
    const send = el.querySelector<HTMLButtonElement>('button.send-review-btn');
    expect(send?.disabled).toBeFalse();
  });

  it('401 : délégué à BookingAuthFailure.handle', () => {
    const auth = TestBed.inject(BookingAuthFailure);
    const handle = spyOn(auth, 'handle').and.returnValue({ kind: 'expired', message: 'Session expirée' });
    const fixture = render([booking()], { 7: false });
    openAndSubmit(fixture);
    http.expectOne(r => r.method === 'POST').flush({}, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(handle).toHaveBeenCalledTimes(1);
    expect((handle.calls.mostRecent().args[0] as { status: number }).status).toBe(401);
    expect(fixture.componentInstance.reviewError()).toBe('Session expirée');
  });

  it('réponse tardive de /exists après changement de compte : ignorée', () => {
    const fixture = TestBed.createComponent(MyBookingsComponent);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/bookings/client/10')).flush([booking()]);
    session.setSession({ id: 99, name: 'Autre', email: 'o@x.test', phone: '', role: 'CLIENT' });
    http.expectOne(r => r.url.endsWith('/reviews/booking/7/exists')).flush(false);
    fixture.detectChanges();
    expect(fixture.componentInstance.reviewableBookings().size).toBe(0);
    expect(leaveButton(fixture)).toBeNull();
  });

  it('réponse tardive du POST après changement de compte : ignorée', () => {
    const fixture = render([booking()], { 7: false });
    openAndSubmit(fixture);
    session.setSession({ id: 99, name: 'Autre', email: 'o@x.test', phone: '', role: 'CLIENT' });
    http.expectOne(r => r.method === 'POST').flush(
      { message: 'Réservation introuvable.' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(fixture.componentInstance.reviewError()).toBe('');
    expect(fixture.componentInstance.reviewedBookings().size).toBe(0);
    expect(fixture.componentInstance.successMessage()).toBe('');
  });
});
