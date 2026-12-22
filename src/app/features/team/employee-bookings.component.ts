import { Component, Input, OnChanges, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { BookingAuthFailure } from '../../core/services/booking-auth-failure';
import { BookingService } from '../../core/services/booking.service';
import { LanguageService } from '../../core/services/language.service';
import { SessionService } from '../../core/services/session.service';
import { TeamContext } from '../../core/services/team.service';
import { ProfessionalBooking } from '../../core/models/booking.models';

/** Retour après reconnexion (route acceptée par la page de connexion). */
const PERSONAL_RETURN = '/employee/dashboard';
type PersonalAction = 'reject' | 'complete' | 'cancel';

@Component({
  selector: 'app-employee-bookings',
  standalone: true,
  imports: [CommonModule],
  template: `
<section class="panel personal-bookings" *ngIf="showPersonalBookings" aria-labelledby="personal-bookings-title"><div class="panel-heading"><div><p class="eyebrow">{{lang.copy().personalEyebrow}}</p><h2 id="personal-bookings-title">{{lang.copy().personalTitle}} <span class="count-chip" *ngIf="openPersonalBookings.length">{{openPersonalBookings.length}}</span></h2><p class="subtle">{{lang.copy().personalIntro}}</p></div></div><p class="alert success" role="status" *ngIf="personalMessage">{{personalMessage}}</p><div class="personal-load-error" *ngIf="personalState==='error'"><p class="alert error" role="alert">{{personalError}}</p><button type="button" class="compact" (click)="loadPersonalBookings()">{{lang.copy().personalRetry}}</button></div><article class="personal-booking" *ngFor="let b of openPersonalBookings" [attr.aria-busy]="personalBusyId===b.id"><div class="personal-booking-main"><div class="booking-date-cell"><strong>{{b.slot.startTime | date:'dd/MM/yyyy'}}</strong><small>{{b.slot.startTime | date:'HH:mm'}}<span *ngIf="b.slot.endTime"> – {{b.slot.endTime | date:'HH:mm'}}</span></small></div><div class="personal-booking-detail"><strong>{{personalServices(b)}}</strong><small>{{lang.copy().personalClientLabel}} : {{personalClient(b)}}</small></div><span class="badge" [class.pending]="b.status==='PENDING'">{{personalStatus(b)}}</span><strong class="table-price">{{b.servicePrice | number:'1.0-2'}} DH</strong></div><p class="subtle personal-regularize" role="note" *ngIf="!b.client">{{lang.copy().personalDeletedClientNotice}}</p><div class="booking-action-group" *ngIf="b.client"><ng-container *ngIf="b.status==='PENDING'"><button type="button" class="compact danger" (click)="personalAction(b,'reject')" [disabled]="personalBusyId!==null">{{personalBusyId===b.id ? lang.copy().personalInProgress : lang.copy().personalReject}}</button></ng-container><ng-container *ngIf="b.status==='CONFIRMED'"><button type="button" class="compact" (click)="personalAction(b,'complete')" [disabled]="personalBusyId!==null">{{lang.copy().personalComplete}}</button><button type="button" class="compact danger" (click)="personalAction(b,'cancel')" [disabled]="personalBusyId!==null">{{lang.copy().personalCancel}}</button></ng-container></div><p class="alert error personal-action-error" role="alert" *ngIf="personalErrors[b.id]">{{personalErrors[b.id]}}</p></article></section>
  `,
  styleUrls: ['./team.component.css', './team-management.css', './team-responsive.css', './team-updates.css', './team-redesign.css', './team-bookings.css'],
})
export class EmployeeBookingsComponent implements OnChanges, OnDestroy {
  readonly lang = inject(LanguageService);
  /** Nouvelle référence à chaque actualisation de l'espace : déclenche une relecture. */
  @Input({ required: true }) context!: TeamContext;
  private active = true;
  private readonly bookingApi = inject(BookingService);
  private readonly bookingAuth = inject(BookingAuthFailure);
  private readonly accountSession = inject(SessionService);
  /*
   * Employé rattaché : anciennes réservations du profil personnel (GET /bookings/barber/{compte}).
   * PENDING : refus seulement ; CONFIRMED : terminer ou annuler. Jamais d'acceptation.
   */
  personalBookings: ProfessionalBooking[] = [];
  personalState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  personalError = '';
  personalMessage = '';
  personalBusyId: number | null = null;
  personalErrors: Record<number, string> = {};
  private personalVersion = 0;

  ngOnChanges(): void { void this.loadPersonalBookings(); }
  ngOnDestroy(): void { this.active = false; this.personalVersion++; }

  /** Réservations personnelles encore à clôturer : seuls PENDING et CONFIRMED sont retenus. */
  get openPersonalBookings() { return this.personalBookings.filter(b => b.status === 'PENDING' || b.status === 'CONFIRMED'); }
  /** Section réservée à l'employé, visible s'il reste une réservation à traiter, après un échec de chargement ou pour la confirmation de la dernière action. */
  get showPersonalBookings() { return (this.personalState === 'error' || this.openPersonalBookings.length > 0 || !!this.personalMessage); }
  personalServices(b: ProfessionalBooking) { return b.services?.length ? b.services.map(s => s.name).join(', ') : this.lang.copy().personalNoService; }
  personalClient(b: ProfessionalBooking) { return b.client?.name || this.lang.copy().deletedClient; }
  personalStatus(b: ProfessionalBooking) { return b.status === 'PENDING' ? this.lang.copy().personalStatusPending : this.lang.copy().personalStatusConfirmed; }
  /** Identifiant du compte connecté (même source que l'écran des réservations professionnelles). */
  private accountId(): number | null {
      const id = Number(this.accountSession.user()?.id);
      return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  private clearPersonalBookings(): void {
      this.personalVersion++;
      this.personalBookings = []; this.personalState = 'idle'; this.personalError = ''; this.personalMessage = ''; this.personalErrors = {};
  }
  /** Chargement en arrière-plan : un échec reste dans la section, le reste du tableau de bord demeure utilisable. */
  async loadPersonalBookings(): Promise<void> {
      const accountId = this.accountId();
      if (!accountId) { this.clearPersonalBookings(); return; }
      const version = ++this.personalVersion;
      this.personalState = 'loading';
      const used = this.bookingAuth.capture();
      try {
          const list = await firstValueFrom(this.bookingApi.getBarberBookings(accountId));
          if (!this.active || version !== this.personalVersion) return;
          this.personalBookings = Array.isArray(list) ? list : [];
          this.personalError = '';
          this.personalState = 'ready';
      }
      catch (e) {
          if (!this.active || version !== this.personalVersion) return;
          // 401 : une seule déconnexion, ignorée si la session a déjà changé (« stale ») ; aucune relance automatique.
          const auth = this.bookingAuth.handle(e, used, PERSONAL_RETURN);
          this.personalBookings = [];
          this.personalError = auth.kind === 'expired' || auth.kind === 'forbidden' ? auth.message : this.lang.copy().personalLoadFailed;
          this.personalState = 'error';
      }
  }
  async personalAction(b: ProfessionalBooking, action: PersonalAction): Promise<void> {
      if (this.personalBusyId !== null) return;
      if (action === 'reject' ? b.status !== 'PENDING' : b.status !== 'CONFIRMED') return;
      const accountId = this.accountId();
      if (!accountId) return;
      this.personalBusyId = b.id;
      this.personalMessage = '';
      const errors = { ...this.personalErrors };
      delete errors[b.id];
      this.personalErrors = errors;
      const used = this.bookingAuth.capture();
      try {
          const request = action === 'reject' ? this.bookingApi.rejectBooking(b.id)
              : action === 'cancel' ? this.bookingApi.cancelBookingByBarber(b.id, accountId)
              : this.bookingApi.completeBookingByBarber(b.id, { barberId: accountId });
          const updated = await firstValueFrom(request);
          if (!this.active) return;
          const done = ({ reject: 'REJECTED', complete: 'COMPLETED', cancel: 'CANCELLED' } as const)[action];
          this.personalBookings = this.personalBookings.map(item => item.id !== b.id ? item : updated?.id === b.id && updated.status ? updated : { ...item, status: done });
          const t = this.lang.copy();
          this.personalMessage = action === 'reject' ? t.personalRejected : action === 'cancel' ? t.personalCancelled : t.personalCompleted;
      }
      catch (e) {
          if (!this.active) return;
          const auth = this.bookingAuth.handle(e, used, PERSONAL_RETURN);
          if (auth.kind === 'stale') return;
          this.personalErrors = { ...this.personalErrors, [b.id]: auth.kind === 'other' ? this.personalFailure(e) : auth.message };
      }
      finally {
          if (this.personalBusyId === b.id) this.personalBusyId = null;
      }
  }
  /** 404 : message fixe ; 400 et 409 : message du serveur (règles d'annulation, rattachement) ; sinon message générique. */
  private personalFailure(e: unknown): string {
      const status = (e as { status?: number } | null)?.status;
      const reason = (e as { error?: { message?: unknown } } | null)?.error?.message;
      if (status === 404) return this.lang.copy().personalNotFound;
      if ((status === 400 || status === 409) && typeof reason === 'string' && reason.trim()) return reason;
      return this.lang.copy().personalActionFailed;
  }
}
