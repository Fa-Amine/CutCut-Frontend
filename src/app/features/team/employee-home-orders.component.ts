import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { BarberHomeOrdersService } from '../../core/services/barber-home-orders.service';
import { HomeOrderResponse } from '../../core/services/home-order.service';
import { LanguageService } from '../../core/services/language.service';
import { TeamContext } from '../../core/services/team.service';

type HomeOrderAction = 'start' | 'complete' | 'cancel';
const HOME_MAX_PAGES = 10;

@Component({
  selector: 'app-employee-home-orders',
  standalone: true,
  imports: [CommonModule],
  template: `
<section class="panel personal-home-orders" *ngIf="showHomeOrders" aria-labelledby="personal-home-orders-title"><div class="panel-heading"><div><p class="eyebrow">{{lang.copy().personalEyebrow}}</p><h2 id="personal-home-orders-title">{{lang.copy().homeOrdersTitle}} <span class="count-chip" *ngIf="openHomeOrders.length">{{openHomeOrders.length}}</span></h2><p class="subtle">{{lang.copy().homeOrdersIntro}}</p></div></div><p class="alert success" role="status" *ngIf="homeMessage">{{homeMessage}}</p><div class="personal-load-error home-reconnect" *ngIf="homeState==='reconnect'"><p class="personal-regularize">{{lang.copy().homeOrdersReconnect}}</p><button type="button" class="compact" (click)="reconnect.emit()">{{lang.copy().homeOrdersReconnectAction}}</button></div><div class="personal-load-error" *ngIf="homeState==='error'"><p class="alert error" role="alert">{{homeError}}</p><button type="button" class="compact" (click)="loadHomeOrders()">{{lang.copy().personalRetry}}</button></div><p class="personal-regularize home-truncated" *ngIf="homeTruncated">{{lang.copy().homeOrdersTruncated}}</p><article class="personal-booking home-order" *ngFor="let o of openHomeOrders" [attr.aria-busy]="homeBusyId===o.id"><div class="personal-booking-main"><div class="booking-date-cell"><strong>{{lang.copy().homeOrderWhenLabel}}</strong><small>{{homeTime(o)}}</small></div><div class="personal-booking-detail"><strong>{{o.serviceDescription}}</strong><small>{{lang.copy().personalClientLabel}} : {{o.clientName || lang.copy().deletedClient}}</small><small *ngIf="o.address">{{o.address}}</small><small *ngIf="o.note">{{o.note}}</small></div><span class="badge">{{homeStatus(o)}}</span><strong class="table-price" *ngIf="o.agreedPrice != null">{{o.agreedPrice | number:'1.0-2'}} DH</strong></div><div class="booking-action-group" *ngIf="homeCancelId!==o.id"><ng-container *ngIf="o.status==='CONFIRMED'"><button type="button" class="compact" (click)="homeAction(o,'start')" [disabled]="homeBusyId!==null">{{homeBusyId===o.id ? lang.copy().personalInProgress : lang.copy().homeOrderStart}}</button><button type="button" class="compact danger" (click)="askHomeCancel(o)" [disabled]="homeBusyId!==null">{{lang.copy().homeOrderCancel}}</button></ng-container><ng-container *ngIf="o.status==='IN_PROGRESS'"><button type="button" class="compact" (click)="homeAction(o,'complete')" [disabled]="homeBusyId!==null">{{homeBusyId===o.id ? lang.copy().personalInProgress : lang.copy().homeOrderComplete}}</button></ng-container></div><div class="home-cancel-confirm" role="group" [attr.aria-labelledby]="'home-cancel-q-'+o.id" *ngIf="homeCancelId===o.id"><p class="personal-regularize" [id]="'home-cancel-q-'+o.id">{{lang.copy().homeOrderCancelQuestion}}</p><div class="booking-action-group"><button type="button" class="compact danger" (click)="homeAction(o,'cancel')" [disabled]="homeBusyId!==null">{{homeBusyId===o.id ? lang.copy().personalInProgress : lang.copy().homeOrderCancelConfirm}}</button><button type="button" class="compact" (click)="keepHomeOrder()" [disabled]="homeBusyId!==null">{{lang.copy().homeOrderCancelKeep}}</button></div></div><p class="alert error personal-action-error" role="alert" *ngIf="homeErrors[o.id]">{{homeErrors[o.id]}}</p></article></section>
  `,
  styleUrls: ['./team.component.css', './team-management.css', './team-responsive.css', './team-updates.css', './team-redesign.css', './team-bookings.css'],
})
export class EmployeeHomeOrdersComponent implements OnChanges, OnDestroy {
  readonly lang = inject(LanguageService);
  /** Nouvelle référence à chaque actualisation de l'espace : déclenche une relecture. */
  @Input({ required: true }) context!: TeamContext;
  private active = true;
  @Output() reconnect = new EventEmitter<void>();
  private readonly homeOrdersApi = inject(BarberHomeOrdersService);
  private readonly accountAuth = inject(AuthService);
  /*
   * Employé rattaché : anciennes commandes à domicile attribuées au profil personnel (jeton domicile).
   * CONFIRMED : démarrer ou annuler ; IN_PROGRESS : terminer. Aucune offre ni nouvelle demande.
   */
  homeOrders: HomeOrderResponse[] = [];
  homeState: 'idle' | 'loading' | 'ready' | 'error' | 'reconnect' = 'idle';
  homeError = '';
  homeMessage = '';
  homeBusyId: number | null = null;
  homeCancelId: number | null = null;
  homeErrors: Record<number, string> = {};
  private homeVersion = 0;
  /** Borne de lecture atteinte (10 pages de 20) : des commandes plus anciennes peuvent manquer. */
  homeTruncated = false;
  /** Après un 401 domicile : plus aucun appel jusqu'à la reconnexion (pas de boucle). */
  private homeAuthBlocked = false;

  ngOnChanges(): void { void this.loadHomeOrders(); }
  ngOnDestroy(): void { this.active = false; this.homeVersion++; }

  /** Commandes à domicile encore à clôturer : seules CONFIRMED et IN_PROGRESS sont retenues. */
  get openHomeOrders() { return this.homeOrders.filter(o => o.status === 'CONFIRMED' || o.status === 'IN_PROGRESS'); }
  get showHomeOrders() { return (this.homeState === 'error' || this.homeState === 'reconnect' || this.openHomeOrders.length > 0 || this.homeTruncated || !!this.homeMessage); }
  homeStatus(o: HomeOrderResponse) { return o.status === 'IN_PROGRESS' ? this.lang.copy().homeOrderStatusInProgress : this.lang.copy().homeOrderStatusConfirmed; }
  homeTime(o: HomeOrderResponse): string {
      if (!o.requestedStartAt) return this.lang.copy().homeOrderAsap;
      const date = new Date(o.requestedStartAt);
      if (Number.isNaN(date.getTime())) return this.lang.copy().homeOrderAsap;
      return new Intl.DateTimeFormat(this.lang.locale(), { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  }
  private homeReady(): boolean { return !this.homeAuthBlocked && !!this.accountAuth.getHomeServiceToken(); }
  private homeReconnect(): void {
      this.homeOrders = []; this.homeState = 'reconnect'; this.homeError = ''; this.homeCancelId = null; this.homeTruncated = false;
  }
  /** Sans jeton domicile : message de reconnexion, aucun appel. Après un 401 : aucune relance. */
  async loadHomeOrders(): Promise<void> {
      const version = ++this.homeVersion;
      if (!this.homeReady()) { this.homeReconnect(); return; }
      this.homeState = 'loading';
      try {
          // Liste triée par date de création, tous statuts confondus : lecture page par page (10 pages au plus).
          const all: HomeOrderResponse[] = [];
          let pageNo = 0;
          let truncated = false;
          for (;;) {
              const page = await firstValueFrom(this.homeOrdersApi.getMine(pageNo));
              if (!this.active || version !== this.homeVersion) return;
              if (Array.isArray(page?.content)) all.push(...page.content);
              const total = Number(page?.totalPages) || 0;
              const current = Number.isInteger(page?.number) ? Number(page.number) : pageNo;
              if (current + 1 >= total) break;
              if (pageNo + 1 >= HOME_MAX_PAGES) { truncated = true; break; }
              pageNo++;
          }
          this.homeOrders = all;
          this.homeTruncated = truncated;
          this.homeError = '';
          this.homeState = 'ready';
      }
      catch (e) {
          if (!this.active || version !== this.homeVersion) return;
          if ((e as { status?: number } | null)?.status === 401) { this.homeAuthBlocked = true; this.homeReconnect(); return; }
          this.homeOrders = [];
          this.homeError = this.lang.copy().homeOrdersLoadFailed;
          this.homeState = 'error';
      }
  }
  /** Annuler demande une confirmation explicite avant l'appel. */
  askHomeCancel(o: HomeOrderResponse): void { if (this.homeBusyId === null && o.status === 'CONFIRMED') this.homeCancelId = o.id; }
  keepHomeOrder(): void { this.homeCancelId = null; }
  async homeAction(o: HomeOrderResponse, action: HomeOrderAction): Promise<void> {
      if (this.homeBusyId !== null) return;
      if (action === 'complete' ? o.status !== 'IN_PROGRESS' : o.status !== 'CONFIRMED') return;
      if (action === 'cancel' && this.homeCancelId !== o.id) return;
      const errors = { ...this.homeErrors };
      delete errors[o.id];
      this.homeErrors = errors;
      this.homeMessage = '';
      if (!this.homeReady()) { this.homeVersion++; this.homeReconnect(); return; }
      this.homeBusyId = o.id;
      try {
          const request = action === 'start' ? this.homeOrdersApi.start(o.id)
              : action === 'complete' ? this.homeOrdersApi.complete(o.id)
              : this.homeOrdersApi.cancel(o.id);
          await firstValueFrom(request, { defaultValue: undefined });
          if (!this.active) return;
          const t = this.lang.copy();
          this.homeCancelId = null;
          this.homeMessage = action === 'start' ? t.homeOrderStarted : action === 'complete' ? t.homeOrderCompleted : t.homeOrderCancelled;
          // Le bouton reste désactivé jusqu'à la fin du rechargement : aucun second envoi sur l'ancien statut.
          await this.loadHomeOrders();
      }
      catch (e) {
          if (!this.active) return;
          if ((e as { status?: number } | null)?.status === 401) { this.homeAuthBlocked = true; this.homeVersion++; this.homeReconnect(); return; }
          this.homeErrors = { ...this.homeErrors, [o.id]: this.homeFailure(e) };
      }
      finally {
          if (this.homeBusyId === o.id) this.homeBusyId = null;
      }
  }
  /** 400/403/404/409 : message du serveur s'il existe ; sinon message générique. */
  private homeFailure(e: unknown): string {
      const status = (e as { status?: number } | null)?.status;
      const reason = (e as { error?: { message?: unknown } } | null)?.error?.message;
      if ([400, 403, 404, 409].includes(status ?? 0) && typeof reason === 'string' && reason.trim()) return reason;
      if (status === 404) return this.lang.copy().homeOrderNotFound;
      return this.lang.copy().homeOrderActionFailed;
  }
}
