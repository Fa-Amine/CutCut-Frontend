import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { AvatarModule } from 'primeng/avatar';
import { MessageModule } from 'primeng/message';
import { LanguageService } from '../../../core/services/language.service';
import { BookingService } from '../../../core/services/booking.service';
import { SessionService } from '../../../core/services/session.service';
import { ClientBooking } from '../../../core/models/booking.models';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ReviewService } from '../../../core/services/review.service';
import { BookingAuthFailure, BookingSessionSnapshot } from '../../../core/services/booking-auth-failure';

/** Refus 403 connus de POST /api/reviews : messages courts du serveur, affichés tels quels. */
const REVIEW_FORBIDDEN: ReadonlySet<string> = new Set([
  'Seul un client peut laisser un avis.',
  'Laissez un avis avec votre propre compte client.',
]);
const REVIEW_ALREADY_EXISTS = 'Un avis existe déjà pour cette réservation.';
const REVIEW_MAX_LENGTH = 1000;

type UiBookingStatus = 'PENDING' | 'CONFIRMED' | 'AWAITING' | 'COMPLETED' | 'CANCELLED';
type FilterType = 'ALL' | 'PENDING' | 'CONFIRMED' | 'AWAITING' | 'COMPLETED' | 'CANCELLED';

@Component({
  selector: 'app-my-bookings',
  standalone: true,
  imports: [
    CommonModule, FormsModule, ButtonModule, TagModule,
    AvatarModule, MessageModule, LoadingSpinnerComponent,
    ErrorAlertComponent, EmptyStateComponent
  ],
  templateUrl: './my-bookings.component.html',
  styleUrl: './my-bookings.component.css'
})
export class MyBookingsComponent {
  private bookingService = inject(BookingService);
  private sessionService = inject(SessionService);
  private reviewService = inject(ReviewService);
  private bookingAuth = inject(BookingAuthFailure);
  langService = inject(LanguageService);

  isLoading = signal(true);
  errorMessage = signal('');
  successMessage = signal('');
  bookings = signal<ClientBooking[]>([]);
  activeFilter = signal<FilterType>('ALL');

  reviewingBookingId = signal<number | null>(null);
  reviewStars = signal(5);
  reviewComment = signal('');
  reviewedBookings = signal<Set<number>>(new Set());
  /** Réservations COMPLETED pour lesquelles /exists a répondu false : seules à proposer un avis. */
  reviewableBookings = signal<Set<number>>(new Set());
  reviewSubmitting = signal(false);
  reviewError = signal('');

  filteredBookings = computed(() => {
    const filter = this.activeFilter();
    return this.bookings().filter(booking => {
      const mapped = this.mapStatus(booking);
      if (filter === 'ALL') return true;
      return mapped === filter;
    });
  });

  countAll = computed(() => this.bookings().length);
  countPending = computed(() => this.bookings().filter(b => this.mapStatus(b) === 'PENDING').length);
  countConfirmed = computed(() => this.bookings().filter(b => this.mapStatus(b) === 'CONFIRMED').length);
  countAwaiting = computed(() => this.bookings().filter(b => this.mapStatus(b) === 'AWAITING').length);
  countCompleted = computed(() => this.bookings().filter(b => this.mapStatus(b) === 'COMPLETED').length);
  countCancelled = computed(() => this.bookings().filter(b => this.mapStatus(b) === 'CANCELLED').length);

  upcomingBookings = computed(() =>
    this.filteredBookings().filter(booking => {
      const status = this.mapStatus(booking);
      return status === 'PENDING' || status === 'CONFIRMED' || status === 'AWAITING';
    })
  );

  pastBookings = computed(() =>
    this.filteredBookings().filter(booking => {
      const status = this.mapStatus(booking);
      return status === 'COMPLETED' || status === 'CANCELLED';
    })
  );

  constructor() { this.loadBookings(); }

  setFilter(filter: FilterType) {
    this.activeFilter.set(filter);
  }

  loadBookings() {
    const clientId = this.sessionService.userId();
    if (!clientId) {
      this.errorMessage.set('Utilisateur introuvable.');
      this.isLoading.set(false);
      return;
    }
    this.isLoading.set(true);
    this.errorMessage.set('');
    const used = this.bookingAuth.capture();
    this.bookingService.getClientBookings(clientId).subscribe({
      next: (response) => {
        this.bookings.set(response);
        this.isLoading.set(false);
        this.reviewedBookings.set(new Set());
        this.reviewableBookings.set(new Set());
        response.forEach(b => {
          if (b.status === 'COMPLETED' && b.barber) this.checkReviewable(b.id);
        });
      },
      error: (error) => {
        this.isLoading.set(false);
        const auth = this.bookingAuth.handle(error, used);
        if (auth.kind === 'stale') return;
        this.errorMessage.set(auth.kind !== 'other' ? auth.message : error?.error?.message || 'Impossible de charger les reservations.');
      }
    });
  }

  cancelBooking(bookingId: number) {
    const clientId = this.sessionService.userId();
    if (!clientId) return;
    this.errorMessage.set('');
    this.successMessage.set('');
    const used = this.bookingAuth.capture();
    this.bookingService.cancelBookingByClient(bookingId, { clientId }).subscribe({
      next: (updatedBooking) => {
        this.bookings.update(items =>
          items.map(item => item.id === bookingId ? updatedBooking : item)
        );
        this.successMessage.set('Reservation annulee avec succes.');
        setTimeout(() => this.successMessage.set(''), 2500);
      },
      error: (error) => {
        const auth = this.bookingAuth.handle(error, used);
        if (auth.kind === 'stale') return;
        this.errorMessage.set(auth.kind !== 'other' ? auth.message : error?.error?.message || 'Impossible d\'annuler la reservation.');
      }
    });
  }

  /** Interroge /exists ; une réponse arrivée après un changement de compte est ignorée. */
  private checkReviewable(bookingId: number) {
    const used = this.bookingAuth.capture();
    this.reviewService.hasReview(bookingId).subscribe({
      next: (has) => {
        if (!this.isSameSession(used)) return;
        if (has === true) this.markReviewed(bookingId);
        else if (has === false) this.reviewableBookings.update(s => new Set([...s, bookingId]));
      },
      // Erreur (401, 403, 404, réseau) : aucune action d'avis proposée, la liste reste affichée.
      error: () => {}
    });
  }

  canReview(booking: ClientBooking): boolean {
    return booking.status === 'COMPLETED' && !!booking.barber
      && this.reviewableBookings().has(booking.id) && !this.reviewedBookings().has(booking.id);
  }

  startReview(bookingId: number) {
    if (this.reviewSubmitting()) return;
    this.reviewingBookingId.set(bookingId);
    this.reviewStars.set(5);
    this.reviewComment.set('');
    this.reviewError.set('');
  }

  cancelReview() {
    if (this.reviewSubmitting()) return;
    this.reviewingBookingId.set(null);
    this.reviewError.set('');
  }

  submitReview(bookingId: number) {
    if (this.reviewSubmitting()) return;
    const booking = this.bookings().find(b => b.id === bookingId);
    if (!booking || !this.canReview(booking)) return;
    const stars = this.reviewStars();
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      this.reviewError.set('Choisissez une note entre 1 et 5 étoiles.');
      return;
    }
    const comment = (this.reviewComment() ?? '').trim();
    if (comment.length > REVIEW_MAX_LENGTH) {
      this.reviewError.set(`Le commentaire ne doit pas dépasser ${REVIEW_MAX_LENGTH} caractères.`);
      return;
    }
    this.reviewError.set('');
    this.successMessage.set('');
    this.reviewSubmitting.set(true);
    const used = this.bookingAuth.capture();
    this.reviewService.addReview({ bookingId, stars, comment: comment || undefined }).subscribe({
      next: () => {
        this.reviewSubmitting.set(false);
        if (!this.isSameSession(used)) return;
        this.markReviewed(bookingId);
        this.reviewingBookingId.set(null);
        this.successMessage.set('Merci pour votre avis !');
        setTimeout(() => this.successMessage.set(''), 3000);
      },
      error: (error) => {
        this.reviewSubmitting.set(false);
        const auth = this.bookingAuth.handle(error, used);
        // 401 de la session courante : déconnexion et redirection déjà faites par BookingAuthFailure.
        if (auth.kind === 'expired') { this.reviewError.set(auth.message); return; }
        // Réponse tardive d'un ancien compte : ignorée.
        if (auth.kind === 'stale' || !this.isSameSession(used)) return;
        const reason = error?.error?.message;
        const message = typeof reason === 'string' && reason.trim() ? reason : '';
        if (auth.kind === 'forbidden') {
          this.reviewError.set(REVIEW_FORBIDDEN.has(message) ? message : auth.message);
          return;
        }
        if (error?.status === 409 && message === REVIEW_ALREADY_EXISTS) {
          this.markReviewed(bookingId);
          this.reviewingBookingId.set(null);
          return;
        }
        this.reviewError.set(message || 'Impossible d\'envoyer l\'avis.');
      }
    });
  }

  private markReviewed(bookingId: number) {
    this.reviewedBookings.update(s => new Set([...s, bookingId]));
    this.reviewableBookings.update(s => { const next = new Set(s); next.delete(bookingId); return next; });
  }

  private isSameSession(used: BookingSessionSnapshot): boolean {
    const now = this.bookingAuth.capture();
    return now.userId === used.userId && now.token === used.token;
  }

  getStatusLabel(booking: ClientBooking): string {
    const mapped = this.mapStatus(booking);
    switch (mapped) {
      case 'PENDING': return this.langService.isArabic() ? 'قيد الانتظار' : 'En attente';
      case 'CONFIRMED': return this.langService.isArabic() ? 'مؤكد' : 'Confirmee';
      case 'AWAITING': return this.langService.isArabic() ? 'في انتظار الموعد' : 'En attente du RDV';
      case 'COMPLETED': return this.langService.isArabic() ? 'مكتمل' : 'Terminee';
      case 'CANCELLED': return this.langService.isArabic() ? 'ملغى' : 'Annulee';
      default: return '';
    }
  }

  getStatusSeverity(booking: ClientBooking): 'success' | 'warn' | 'danger' | 'contrast' | 'info' {
    const mapped = this.mapStatus(booking);
    switch (mapped) {
      case 'PENDING': return 'warn';
      case 'CONFIRMED': return 'success';
      case 'AWAITING': return 'info';
      case 'COMPLETED': return 'contrast';
      case 'CANCELLED': return 'danger';
      default: return 'warn';
    }
  }

  formatDate(dateTime: string): string {
    const locale = this.langService.isArabic() ? 'ar-MA' : 'fr-FR';
    return new Date(dateTime).toLocaleDateString(locale, {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  formatTime(dateTime: string): string {
    const locale = this.langService.isArabic() ? 'ar-MA' : 'fr-FR';
    return new Date(dateTime).toLocaleTimeString(locale, {
      hour: '2-digit', minute: '2-digit', hour12: false
    });
  }

  getInitials(name: string): string {
    return name.split(' ').filter(Boolean).slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '').join('');
  }

  mapStatus(booking: ClientBooking): UiBookingStatus {
    const status = booking.status;
    const slotTime = new Date(booking.slot.startTime).getTime();
    const now = Date.now();

    switch (status) {
      case 'PENDING': return 'PENDING';
      case 'CONFIRMED':
      case 'ACCEPTED':
        if (slotTime > now) return 'AWAITING';
        return 'COMPLETED';
      case 'COMPLETED': return 'COMPLETED';
      case 'REJECTED':
      case 'CANCELLED':
      case 'CANCELLED_BY_CLIENT': return 'CANCELLED';
      default: return 'PENDING';
    }
  }
}