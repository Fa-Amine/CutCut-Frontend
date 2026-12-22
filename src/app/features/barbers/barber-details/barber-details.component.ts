import { Component, computed, inject, signal, ElementRef, ViewChild, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { AvatarModule } from 'primeng/avatar';
import { TagModule } from 'primeng/tag';
import { MessageModule } from 'primeng/message';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { LanguageService } from '../../../core/services/language.service';
import { BarberService } from '../../../core/services/barber.service';
import { BarberDetails } from '../../../core/models/barber.models';
import { AvailabilityService } from '../../../core/services/availability.service';
import { AvailabilitySlot } from '../../../core/models/availability.models';
import { BookingService } from '../../../core/services/booking.service';
import { BarberServiceService } from '../../../core/services/barber-service.service';
import { SessionService } from '../../../core/services/session.service';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';
import { ChosenGift, LoyaltyGiftComponent } from '../../../shared/loyalty/loyalty-gift.component';
import { MediaPipe } from '../../../shared/media.pipe';
import { TeamService } from '../../../core/services/team.service';
import { SafeUrlPipe } from '../../../core/pipes/safe-url.pipe';
import { BarberPhotoService, BarberPhoto } from '../../../core/services/barber-photo.service';
import { ReviewService, Review } from '../../../core/services/review.service';
import { bookingFailure } from '../../../core/services/booking-failure';
import { BarberServiceItem } from '../../../core/models/booking.models';

interface DayGroup {
  dateKey: string;
  label: string;
  slots: AvailabilitySlot[];
}

@Component({
  selector: 'app-barber-details',
  standalone: true,
  imports: [
    CommonModule, RouterLink, ButtonModule, CardModule,
    AvatarModule, TagModule, MessageModule, ToastModule,
    LoadingSpinnerComponent, ErrorAlertComponent, SafeUrlPipe, MediaPipe, LoyaltyGiftComponent
  ],
  providers: [MessageService],
  templateUrl: './barber-details.component.html',
  styleUrl: './barber-details.component.css'
})
export class BarberDetailsComponent {
  @ViewChild('sectionDay') sectionDay!: ElementRef;
  @ViewChild('sectionSlot') sectionSlot!: ElementRef;
  @ViewChild('sectionSummary') sectionSummary!: ElementRef;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private barberService = inject(BarberService);
  private availabilityService = inject(AvailabilityService);
  private bookingService = inject(BookingService);
  private barberServiceService = inject(BarberServiceService);
  private messageService = inject(MessageService);
  sessionService = inject(SessionService);
  private barberPhotoService = inject(BarberPhotoService);
  private reviewService = inject(ReviewService);
  private team = inject(TeamService);
  langService = inject(LanguageService);

  isLoading = signal(true);
  isBooking = signal(false);
  errorMessage = signal('');
  /** Affichée à côté du bouton : la fiche et la sélection restent visibles. */
  bookingError = signal('');
  successMessage = signal(false);

  barber = signal<BarberDetails | null>(null);
  slots = signal<AvailabilitySlot[]>([]);
  photos = signal<BarberPhoto[]>([]);
  reviews = signal<Review[]>([]);

  services = signal<BarberServiceItem[]>([]);
  selectedServiceIds = signal<number[]>([]);
  lightboxPhoto = signal<string | null>(null);
  selectedDay = signal<string | null>(null);
  selectedSlot = signal<AvailabilitySlot | null>(null);

  /** Cadeau de fidélité utilisé pour cette réservation. */
  gift = signal<ChosenGift | null>(null);
  giftRefresh = signal(0);

  totalPrice = computed(() => {
    const selected = this.services().filter(s =>
      this.selectedServiceIds().includes(s.id)
    );
    if (selected.length === 0) return 0;
    return selected.reduce((sum, s) => sum + s.price, 0) - (this.gift()?.discount ?? 0);
  });

  dayGroups = computed<DayGroup[]>(() => {
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    const map = new Map<string, AvailabilitySlot[]>();

    for (const slot of this.slots()) {
      const dateKey = slot.startTime.slice(0, 10);
      if (dateKey < todayKey) continue;
      if (dateKey === todayKey) {
        const slotTime = new Date(slot.startTime);
        if (slotTime <= now) continue;
      }
      if (!map.has(dateKey)) map.set(dateKey, []);
      map.get(dateKey)!.push(slot);
    }

    return Array.from(map.entries())
      .map(([dateKey, slots]) => ({
        dateKey,
        label: this.formatDateLabel(dateKey),
        slots: slots.sort((a, b) => a.startTime.localeCompare(b.startTime))
      }))
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  });

  availableSlots = computed(() => {
    const day = this.selectedDay();
    if (!day) return [];
    const group = this.dayGroups().find((g) => g.dateKey === day);
    return group?.slots ?? [];
  });

  constructor() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!id || Number.isNaN(id)) {
      this.errorMessage.set('Barbier introuvable.');
      this.isLoading.set(false);
      return;
    }
    // Anciens liens et QR codes d'un centre : la réservation se fait sur la fiche du centre.
    this.team.publicTeam(id).subscribe({
      next: team => {
        if (team) void this.router.navigate(['/centres', id], { replaceUrl: true });
        else this.loadPageData(id);
      },
      error: () => this.loadPageData(id),
    });
  }

  private scrollToSection(el: ElementRef) {
    setTimeout(() => {
      el?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }

  getGoogleMapsUrl(lat: number, lng: number): string {
    return `https://maps.google.com/maps?q=${lat},${lng}&z=15&output=embed`;
  }

  loadPageData(barberId: number) {
    this.isLoading.set(true);
    this.errorMessage.set('');
    this.barberService.getBarberById(barberId).subscribe({
      next: (barberResponse) => {
        this.barber.set(barberResponse);
        this.reloadSlots(barberId, () => {
          this.isLoading.set(false);
        });
        this.loadPhotos(barberId);
        this.loadReviews(barberId);
        this.loadServices(barberId);
      },
      error: (error) => {
        this.errorMessage.set(error?.error?.message || 'Impossible de charger les details du barbier.');
        this.isLoading.set(false);
      }
    });
  }

  loadServices(barberId: number) {
    this.barberServiceService.getServices(barberId).subscribe({
      next: (services) => this.services.set(services),
      error: () => {}
    });
  }

  toggleService(serviceId: number) {
    const current = this.selectedServiceIds();
    if (current.includes(serviceId)) {
      this.selectedServiceIds.set(current.filter(id => id !== serviceId));
      if (this.gift()?.serviceId === serviceId) this.gift.set(null);
    } else {
      this.selectedServiceIds.set([...current, serviceId]);
      this.scrollToSection(this.sectionDay);
    }
  }

  useGift(gift: ChosenGift | null) {
    this.gift.set(gift);
    if (gift && !this.isServiceSelected(gift.serviceId)) this.selectedServiceIds.update(ids => [...ids, gift.serviceId]);
  }

  isServiceSelected(serviceId: number): boolean {
    return this.selectedServiceIds().includes(serviceId);
  }

  openLightbox(url: string) { this.lightboxPhoto.set(url); }
  closeLightbox() { this.lightboxPhoto.set(null); }

  loadPhotos(barberId: number) {
    this.barberPhotoService.getBarberPhotos(barberId).subscribe({
      next: (photos) => this.photos.set(photos),
      error: () => {}
    });
  }

  loadReviews(barberId: number) {
    this.reviewService.getBarberReviews(barberId).subscribe({
      next: (reviews) => this.reviews.set(reviews),
      error: () => {}
    });
  }

  getStars(count: number): string { return '⭐'.repeat(count); }

  getStarDisplay(rating: number): string {
    const rounded = Math.round(rating);
    const full = Math.max(0, Math.min(5, rounded));
    const empty = 5 - full;
    return '★'.repeat(full) + '☆'.repeat(empty);
  }

  private reloadSlots(barberId: number, onDone?: () => void) {
    this.availabilityService.getAvailableSlotsByBarber(barberId).subscribe({
      next: (slotsResponse) => {
        this.slots.set(slotsResponse);
        const stillValidSelectedDay = this.selectedDay()
          && this.dayGroups().some((g) => g.dateKey === this.selectedDay());
        if (!stillValidSelectedDay) {
          this.selectedDay.set(this.dayGroups()[0]?.dateKey ?? null);
        }
        const currentSelectedSlot = this.selectedSlot();
        if (currentSelectedSlot) {
          const stillExists = slotsResponse.some(
            (slot) => slot.id === currentSelectedSlot.id && !slot.booked
          );
          if (!stillExists) this.selectedSlot.set(null);
        }
        onDone?.();
      },
      error: (error) => {
        this.errorMessage.set(error?.error?.message || 'Impossible de recharger les disponibilites.');
        onDone?.();
      }
    });
  }

  chooseDay(day: string) {
    this.selectedDay.set(day);
    this.selectedSlot.set(null);
    this.errorMessage.set('');
    this.scrollToSection(this.sectionSlot);
  }

  chooseSlot(slot: AvailabilitySlot) {
    if (slot.booked) return;
    this.selectedSlot.set(slot);
    this.bookingError.set('');
    this.scrollToSection(this.sectionSummary);
  }

  confirmBooking() {
    const barber = this.barber();
    const slot = this.selectedSlot();

    if (this.sessionService.isGuest()) {
      this.router.navigate(['/login'], {
        queryParams: { redirect: '/barbers/' + barber?.id }
      });
      return;
    }

    const clientId = this.sessionService.userId();
    if (!barber || !slot || !clientId) {
      this.errorMessage.set('Impossible de confirmer la reservation.');
      return;
    }

    if (!this.sessionService.isClient()) {
      this.bookingError.set(this.langService.tr('Seul un compte client peut réserver.'));
      return;
    }
    if (this.services().length > 0 && this.selectedServiceIds().length === 0) {
      this.bookingError.set(this.langService.tr('Choisissez au moins un service pour cette réservation.'));
      return;
    }

    this.isBooking.set(true);
    this.bookingError.set('');

    this.bookingService.createBooking({
      clientId,
      barberId: barber.id,
      slotId: slot.id,
      serviceIds: this.selectedServiceIds().length > 0 ? this.selectedServiceIds() : undefined,
      giftId: this.gift()?.giftId
    }).subscribe({
      next: (booking) => {
        this.isBooking.set(false);
        this.successMessage.set(true);
        this.reloadSlots(barber.id);
        this.selectedSlot.set(null);
        this.selectedServiceIds.set([]);
        this.gift.set(null);
        this.giftRefresh.update(n => n + 1);
        this.messageService.add({
          severity: 'success',
          summary: this.langService.isArabic() ? 'تم إرسال الطلب' : 'Demande envoyée',
          detail: this.langService.isArabic()
            ? `على المهني تأكيد الموعد. المجموع: ${booking.servicePrice} درهم`
            : `Le professionnel doit encore l’accepter. Total : ${booking.servicePrice} DH`,
          life: 4000
        });
        setTimeout(() => this.successMessage.set(false), 2500);
      },
      error: (error) => {
        this.isBooking.set(false);
        const message = error?.error?.message;
        if (this.gift() && typeof message === 'string' && message.includes('cadeau')) {
          this.gift.set(null);
          this.giftRefresh.update(n => n + 1);
          this.bookingError.set(this.langService.tr(message));
          return;
        }
        const failure = bookingFailure(error);
        this.bookingError.set(this.langService.copy()[failure]);
        if (failure === 'slotTaken' || failure === 'slotPast') {
          this.selectedSlot.set(null);
          this.reloadSlots(barber.id);
        }
      }
    });
  }

  formatTime(dateTime: string): string {
    const locale = this.langService.isArabic() ? 'ar-MA' : 'fr-FR';
    return new Date(dateTime).toLocaleTimeString(locale, {
      hour: '2-digit', minute: '2-digit', hour12: false
    });
  }

  formatDateLabel(dateKey: string): string {
    const date = new Date(dateKey);
    const locale = this.langService.isArabic() ? 'ar-MA' : 'fr-FR';
    return date.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: 'short' });
  }

  formatDate(dateTime: string): string {
    const locale = this.langService.isArabic() ? 'ar-MA' : 'fr-FR';
    return new Date(dateTime).toLocaleDateString(locale);
  }

  getInitials(name: string): string {
    return name.split(' ').filter(Boolean).slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '').join('');
  }

}