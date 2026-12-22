import { ChosenGift, LoyaltyGiftComponent } from '../../shared/loyalty/loyalty-gift.component';
import { TrPipe } from '../../shared/tr.pipe';
import { Component, inject, OnInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TeamIconComponent } from './team-icon.component';
import { TeamService, CentreProfile, PublicProfessional, PublicSlot } from '../../core/services/team.service';
import { SessionService } from '../../core/services/session.service';
import { BookingService } from '../../core/services/booking.service';
import { LanguageService } from '../../core/services/language.service';
import { BookingAuthFailure } from '../../core/services/booking-auth-failure';
@Component({ selector: 'app-centre-public', standalone: true, imports: [CommonModule, FormsModule, RouterLink, TeamIconComponent, LoyaltyGiftComponent, TrPipe], templateUrl: './centre-public.component.html', styleUrls: ['./centre-public.component.css', './centre-public-providers.css', './centre-public-booking.css', './centre-public-mobile.css', './centre-reservation-feedback.css'] })
export class CentrePublicComponent implements OnInit, OnDestroy {
  private readonly lang = inject(LanguageService);
    readonly api = inject(TeamService);
    readonly session = inject(SessionService);
    private booking = inject(BookingService);
    private bookingAuth = inject(BookingAuthFailure);
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    profile: CentreProfile | null = null;
    professionals: PublicProfessional[] = [];
    ownerId = 0;
    providerId = 0;
    serviceIds: number[] = [];
    slotId = 0;
    gift: ChosenGift | null = null;
    giftRefresh = 0;
    private readonly noServices: PublicProfessional['services'] = [];
    get giftServices() { return this.selected?.services ?? this.noServices; }
    useGift(gift: ChosenGift | null) { this.gift = gift; if (gift && !this.serviceIds.includes(gift.serviceId)) this.serviceIds = [...this.serviceIds, gift.serviceId]; }
    day = '';
    loading = false;
    busy = false;
    error = '';
    message = '';
    bookingError = '';
    bookingUncertain = false;
    bookingNotice: { id: number | null; employee: string; startTime: string; services: string; amount: number } | null = null;
    @ViewChild('reservationFeedback') private feedbackElement?: ElementRef<HTMLElement>;
    private version = 0;
    private stop: () => void = () => { };
    private alive = true;
    ngOnInit() { const sub = this.route.paramMap.subscribe(params => { this.ownerId = Number(params.get('id')); this.providerId = 0; this.serviceIds = []; this.slotId = 0; this.day = ''; void this.load(); }); const refresh = () => { if (document.visibilityState === 'visible' && !this.loading && !this.busy)
        void this.load(); }; window.addEventListener('focus', refresh); const timer = setInterval(refresh, 30000); this.stop = () => { sub.unsubscribe(); window.removeEventListener('focus', refresh); clearInterval(timer); }; }
    ngOnDestroy() { this.alive = false; this.version++; this.stop(); }
    async load() { if (!Number.isSafeInteger(this.ownerId) || this.ownerId <= 0) {
        this.error = 'Centre introuvable.';
        return;
    } const version = ++this.version; this.loading = true; this.error = ''; try {
        const [profile, professionals] = await Promise.all([firstValueFrom(this.api.publicProfile(this.ownerId)), firstValueFrom(this.api.publicAvailability(this.ownerId))]);
        if (!this.alive || version !== this.version)
            return;
        this.profile = profile;
        this.professionals = professionals;
        if (!this.professionals.some(p => p.barberId === this.providerId))
            this.providerId = (professionals.find(p => p.slots.length) || professionals[0])?.barberId || 0;
        this.reconcile();
    }
    catch (e: any) {
        if (version === this.version)
            this.error = e?.status === 404 ? 'Ce centre est introuvable.' : 'Impossible de charger la fiche et les disponibilités. Réessayez.';
    }
    finally {
        if (version === this.version)
            this.loading = false;
    } }
    get selected() { return this.professionals.find(p => p.barberId === this.providerId) || null; }
    get days() { return [...new Set((this.selected?.slots || []).map(slot => slot.startTime.slice(0, 10)))].sort(); }
    get slots() { return (this.selected?.slots || []).filter(slot => slot.startTime.slice(0, 10) === this.day); }
    get slot(): PublicSlot | null { return this.selected?.slots.find(slot => slot.id === this.slotId) || null; }
    get total() { return (this.selected?.services || []).filter(s => this.serviceIds.includes(s.id)).reduce((total, s) => total + Number(s.price), 0) - (this.gift?.discount ?? 0); }
    get canSubmit() { return Boolean(this.selected && this.slot && this.serviceIds.length && !this.busy && !this.loading && !this.bookingNotice && !this.bookingUncertain); }
    get professionalPreview() { return Boolean(this.session.user() && this.session.user()?.role !== 'CLIENT'); }
    get home() { return this.session.user()?.role === 'CLIENT' ? '/bookings' : this.session.user() ? '/espace-pro' : '/login'; }
    chooseProvider(id: number) { if (this.busy)
        return; this.providerId = Number(id); this.gift = null; this.day = ''; this.serviceIds = []; this.slotId = 0; this.message = ''; this.reconcile(); }
    chooseDay(day: string) { this.day = day; this.slotId = 0; }
    toggleService(id: number) { this.serviceIds = this.serviceIds.includes(id) ? this.serviceIds.filter(value => value !== id) : [...this.serviceIds, id]; if (this.gift && !this.serviceIds.includes(this.gift.serviceId)) this.gift = null; }
    reconcile() { const selected = this.selected; this.serviceIds = this.serviceIds.filter(id => selected?.services.some(s => s.id === id)); if (this.gift && !this.serviceIds.includes(this.gift.serviceId)) this.gift = null; if (!this.days.includes(this.day))
        this.day = this.days[0] || ''; if (!selected?.slots.some(slot => slot.id === this.slotId))
        this.slotId = 0; }
    dateLabel(day: string) { return new Intl.DateTimeFormat(this.lang.locale(), { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(day + 'T12:00:00')); }
    media(path: string) { return this.api.mediaUrl(path); }
    initials(name: string) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase(); }
    activity(value: string) { return ({ COIFFURE: 'Coiffure', ESTHETIQUE: 'Esthétique', ONGLERIE: 'Onglerie', SPA: 'Spa', MULTI: 'Centre de beauté' } as Record<string, string>)[value] || value; }
    mapLink() { const p = this.profile; return p?.latitude != null && p.longitude != null ? 'https://www.openstreetmap.org/?mlat=' + p.latitude + '&mlon=' + p.longitude + '#map=17/' + p.latitude + '/' + p.longitude : ''; }
    private revealFeedback(): void {
        requestAnimationFrame(() => {
            if (!this.alive) return;
            const element = this.feedbackElement?.nativeElement;
            element?.focus({ preventScroll: true });
            const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
            element?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        });
    }
    startAnotherBooking(): void {
        this.bookingNotice = null;
        this.bookingUncertain = false;
        this.bookingError = '';
        this.message = '';
        this.slotId = 0;
        this.serviceIds = [];
    }
    async reserve(): Promise<void> {
        if (!this.canSubmit) return;
        const user = this.session.user();
        if (!user) {
            void this.router.navigate(['/login'], { queryParams: { redirect: '/centres/' + this.ownerId } });
            return;
        }
        if (user.role !== 'CLIENT') {
            this.bookingError = 'Utilisez un compte client pour réserver. Cet aperçu reste consultable avec votre compte professionnel.';
            this.revealFeedback();
            return;
        }
        if (!Number.isSafeInteger(Number(user.id)) || Number(user.id) <= 0) {
            this.bookingError = 'Reconnectez-vous à votre compte client.';
            this.revealFeedback();
            return;
        }
        const selection = {
            employee: this.selected!.name,
            startTime: this.slot!.startTime,
            services: this.selected!.services.filter(service => this.serviceIds.includes(service.id)).map(service => service.name).join(', '),
            amount: this.total
        };
        this.busy = true;
        this.bookingError = '';
        this.message = '';
        const used = this.bookingAuth.capture();
        try {
            const response = await firstValueFrom(this.booking.createBooking({ clientId: Number(user.id), barberId: this.providerId, slotId: this.slotId, serviceIds: [...this.serviceIds], giftId: this.gift?.giftId }));
            // Confirm immediately after the successful API response, before refreshing availability.
            this.bookingNotice = {
                ...selection,
                id: response.id ?? null,
                amount: response.servicePrice != null && Number.isFinite(Number(response.servicePrice)) ? Number(response.servicePrice) : selection.amount
            };
            this.message = 'Votre demande de réservation a été envoyée au centre. Elle attend son acceptation.';
            this.slotId = 0;
            this.serviceIds = [];
            this.gift = null;
            this.giftRefresh++;
            this.revealFeedback();
            await this.load();
            this.revealFeedback();
        } catch (error: any) {
            // 401 : reconnexion avec retour sur cette fiche ; 403 : refus affiché, sans déconnexion.
            const auth = this.bookingAuth.handle(error, used, '/centres/' + this.ownerId);
            if (auth.kind === 'stale') return;
            if (auth.kind !== 'other') { this.bookingError = auth.message; this.revealFeedback(); return; }
            const uncertain = !error?.status || error.status >= 500;
            this.bookingUncertain = uncertain;
            this.bookingError = uncertain
                ? 'L’envoi n’a pas pu être confirmé. Vérifiez Mes réservations avant de réessayer pour éviter une seconde demande.'
                : error?.error?.message || 'La demande n’a pas pu être envoyée. Vérifiez les prestations et le créneau sélectionnés.';
            if (this.gift && !uncertain) { this.gift = null; this.giftRefresh++; }
            if (error?.status === 409) await this.load();
            this.revealFeedback();
        } finally {
            this.busy = false;
        }
    }
}
