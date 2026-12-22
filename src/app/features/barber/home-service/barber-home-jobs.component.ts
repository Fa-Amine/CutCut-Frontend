import { TrPipe } from '../../../shared/tr.pipe';
import { LocationService } from '../../../core/services/location.service';
import { Component, NgZone, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, Subscription, finalize, takeUntil, timer } from 'rxjs';

import { BarberAssignedJobsComponent } from './barber-assigned-jobs.component';

import { LanguageService } from '../../../core/services/language.service';
import {
  AvailableHomeOrder,
  BarberHomeOrdersService,
} from '../../../core/services/barber-home-orders.service';

// Compatible avec les informations d'expiration retournées par le backend.
type TimedHomeOrder = AvailableHomeOrder & {
  expiresAt?: string | null;
  serverNow?: string | null;
};

@Component({
  selector: 'app-barber-home-jobs',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BarberAssignedJobsComponent,
    TrPipe],
  templateUrl: './barber-home-jobs.component.html',
  styleUrls: ['./barber-home-jobs.component.scss'],
})
/** Demandes disponibles et prestations attribuées. Affiché seulement si le service à domicile est activé. */
export class BarberHomeJobsComponent implements OnInit, OnDestroy {
  private readonly lang = inject(LanguageService);
  private api = inject(BarberHomeOrdersService);
  private zone = inject(NgZone);
  private locationService = inject(LocationService);

  orders: AvailableHomeOrder[] = [];

  homeJobsVisible = false;
  homeAuthorized = false;

  radiusKm = 10;
  page = 0;
  totalPages = 0;
  totalElements = 0;

  locating = false;
  loading = false;
  sendingId: number | null = null;

  error = '';
  success = '';

  counterId: number | null = null;
  counterPrice = '';

  private position: {
    latitude: number;
    longitude: number;
  } | null = null;

  private readonly sentPrices = new Map<number, number>();
  private readonly leave$ = new Subject<void>();

  private refreshSubscription?: Subscription;
  private refreshing = false;
  private locationRequest = 0;
  private destroyed = false;

  // Corrige l'heure locale à partir de l'heure fournie par le serveur.
  private serverOffsetMs = 0;

  ngOnInit(): void {
    this.homeAuthorized = false;
    this.homeJobsVisible = true;
    this.error = '';
    this.success = '';

    this.refreshSubscription?.unsubscribe();

    /*
     * Chaque seconde : enlève les cartes arrivées à échéance.
     * Toutes les 8 secondes : recharge les données du backend.
     */
    this.refreshSubscription = timer(1000, 1000).subscribe((tick) => {
      if (
        !this.homeJobsVisible ||
        !this.homeAuthorized ||
        this.destroyed
      ) return;

      this.removeExpiredOrders();

      if (
        (tick + 1) % 8 === 0 &&
        !document.hidden &&
        this.position &&
        !this.busy
      ) {
        this.loadPage(this.page, true);
      }
    });

    this.onHomeAccess(true);
  }

  private stop(): void {
    this.homeJobsVisible = false;
    this.homeAuthorized = false;
    this.locationRequest++;

    this.refreshSubscription?.unsubscribe();
    this.refreshSubscription = undefined;

    this.leave$.next();

    this.locating = false;
    this.loading = false;
    this.refreshing = false;
    this.sendingId = null;
    this.counterId = null;
    this.orders = [];
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stop();
    this.leave$.complete();
  }

  onHomeAccess(enabled: boolean): void {
    const previouslyEnabled = this.homeAuthorized;
    this.homeAuthorized = enabled;

    if (!enabled) {
      this.locationRequest++;
      this.leave$.next();
      this.locating = false;
      this.orders = [];
      this.totalElements = 0;
      this.totalPages = 0;
      this.counterId = null;
      return;
    }

    if (!previouslyEnabled && this.homeJobsVisible) {
      if (this.position) {
        this.loadPage(0);
      } else {
        this.useMyLocation();
      }
    }
  }

  get busy(): boolean {
    return this.locating ||
      this.loading ||
      this.refreshing ||
      this.sendingId !== null;
  }

  get hasPosition(): boolean {
    return this.position !== null;
  }

  /*
   * Utilise le même service GPS que la carte client.
   * Sur Android, il demande l'autorisation native de localisation.
   * Une réponse arrivée après la fermeture de la page est ignorée.
   */
  async useMyLocation(): Promise<void> {
    if (!this.homeAuthorized || !this.homeJobsVisible || this.busy) return;

    this.error = '';
    this.success = '';
    this.locating = true;

    const requestId = ++this.locationRequest;

    try {
      const position = await this.locationService.getCurrentPosition();

      this.zone.run(() => {
        if (
          this.destroyed ||
          !this.homeJobsVisible ||
          !this.homeAuthorized ||
          requestId !== this.locationRequest
        ) return;

        this.position = {
          latitude: position.latitude,
          longitude: position.longitude,
        };

        // Libère l'état GPS avant de lancer la recherche.
        this.locating = false;
        this.loadPage(0);
      });
    } catch (error: unknown) {
      this.zone.run(() => {
        if (
          this.destroyed ||
          !this.homeJobsVisible ||
          !this.homeAuthorized ||
          requestId !== this.locationRequest
        ) return;

        this.error = error instanceof Error
          ? error.message
          : 'Position introuvable. Vérifie le GPS puis réessaie.';
      });
    } finally {
      this.zone.run(() => {
        // Ne modifie pas l'état d'une nouvelle recherche.
        if (
          !this.destroyed &&
          requestId === this.locationRequest
        ) {
          this.locating = false;
        }
      });
    }
  }

  search(): void {
    if (!this.homeAuthorized || !this.homeJobsVisible || this.busy) return;

    this.success = '';

    if (this.position) {
      this.loadPage(0);
    } else {
      this.useMyLocation();
    }
  }

  loadPage(page: number, silent: boolean = false): void {
    if (
      !this.homeAuthorized ||
      !this.homeJobsVisible ||
      this.busy ||
      !this.position
    ) return;

    const radius = Number(this.radiusKm);

    if (!Number.isFinite(radius) || radius < 1 || radius > 30) {
      if (!silent) this.error = 'Choisis un rayon entre 1 et 30 km.';
      return;
    }

    if (!Number.isInteger(page) || page < 0) return;

    this.refreshing = true;
    this.loading = !silent;

    if (!silent) {
      this.error = '';
      this.counterId = null;
    }

    this.api.getAvailable(
      this.position.latitude,
      this.position.longitude,
      radius,
      page
    )
      .pipe(
        takeUntil(this.leave$),
        finalize(() => {
          this.loading = false;
          this.refreshing = false;
        })
      )
      .subscribe({
        next: (result) => {
          if (!this.homeAuthorized || !this.homeJobsVisible) return;

          this.synchronizeClock(result.content);

          this.orders = result.content;
          this.page = result.number;
          this.totalPages = result.totalPages;
          this.totalElements = result.totalElements;
          this.error = '';

          this.removeExpiredOrders();

          // Ferme une contre-proposition si la demande a disparu.
          if (
            this.counterId !== null &&
            !this.orders.some((order) => order.id === this.counterId)
          ) {
            this.counterId = null;
            this.counterPrice = '';
          }

          // Une page peut devenir vide après expiration de ses demandes.
          if (this.page > 0 && this.page >= this.totalPages) {
            this.page = Math.max(0, this.totalPages - 1);
          }
        },
        error: (error: unknown) => {
          if (
            error instanceof HttpErrorResponse &&
            (error.status === 401 || error.status === 403)
          ) {
            this.onHomeAccess(false);
            this.error = this.errorMessage(error);
            return;
          }

          // Une erreur réseau ne supprime pas les cartes encore valides.
          if (!silent) this.error = this.errorMessage(error);
        },
      });
  }

  openCounter(order: AvailableHomeOrder): void {
    if (this.busy || !this.homeAuthorized || !this.homeJobsVisible) return;
    if (this.rejectExpiredOrder(order)) return;

    this.error = '';
    this.success = '';
    this.counterId = order.id;
    this.counterPrice = String(
      this.sentPrices.get(order.id) ?? order.proposedPrice
    );
  }

  closeCounter(): void {
    if (this.sendingId !== null) return;

    this.counterId = null;
    this.counterPrice = '';
  }

  submitCounter(order: AvailableHomeOrder): void {
    const text = this.counterPrice.trim().replace(',', '.');

    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
      this.error = 'Saisis un prix valide avec deux décimales maximum.';
      return;
    }

    this.sendOffer(order, Number(text));
  }

  sendOffer(order: AvailableHomeOrder, price: number): void {
    if (!this.homeAuthorized || !this.homeJobsVisible || this.busy) return;
    if (this.rejectExpiredOrder(order)) return;

    if (!Number.isFinite(price) || price <= 0 || price > 99999999.99) {
      this.error = 'Le prix doit être supérieur à zéro et ne pas dépasser 99 999 999,99 MAD.';
      return;
    }

    this.error = '';
    this.success = '';
    this.sendingId = order.id;

    // Le backend contrôle à nouveau l'échéance avant l'enregistrement.
    this.api.submitOffer(order.id, price)
      .pipe(
        takeUntil(this.leave$),
        finalize(() => { this.sendingId = null; })
      )
      .subscribe({
        next: (offer) => {
          this.sentPrices.set(order.id, offer.price);
          this.counterId = null;
          this.counterPrice = '';
          this.success =
            `Proposition de ${this.money(offer.price)} MAD enregistrée. Le client choisit son professionnel de beauté.`;
        },
        error: (error: unknown) => {
          this.error = this.errorMessage(error);
          this.removeExpiredOrders();
        },
      });
  }

  /*
   * Une demande programmée expire au plus tard à l'heure choisie.
   * expiresAt contient aussi l'échéance des demandes immédiates.
   */
  private deadline(order: AvailableHomeOrder): number | null {
    const timedOrder = order as TimedHomeOrder;
    const dates = [timedOrder.expiresAt, order.requestedStartAt];
    let deadline: number | null = null;

    for (const value of dates) {
      if (!value) continue;

      const milliseconds = Date.parse(value);
      if (!Number.isFinite(milliseconds)) continue;

      deadline = deadline === null
        ? milliseconds
        : Math.min(deadline, milliseconds);
    }

    return deadline;
  }

  private isExpired(order: AvailableHomeOrder): boolean {
    const deadline = this.deadline(order);

    return deadline !== null &&
      deadline <= Date.now() + this.serverOffsetMs;
  }

  private removeExpiredOrders(): void {
    const previousCount = this.orders.length;
    this.orders = this.orders.filter((order) => !this.isExpired(order));

    const removedCount = previousCount - this.orders.length;

    if (removedCount > 0) {
      this.totalElements = Math.max(0, this.totalElements - removedCount);

      if (
        this.counterId !== null &&
        !this.orders.some((order) => order.id === this.counterId)
      ) {
        this.counterId = null;
        this.counterPrice = '';
      }
    }
  }

  private rejectExpiredOrder(order: AvailableHomeOrder): boolean {
    if (!this.isExpired(order)) return false;

    this.removeExpiredOrders();
    this.error = 'Cette demande a expiré. Choisis une autre demande.';
    return true;
  }

  private synchronizeClock(orders: AvailableHomeOrder[]): void {
    for (const order of orders) {
      const serverNow = (order as TimedHomeOrder).serverNow;
      if (!serverNow) continue;

      const milliseconds = Date.parse(serverNow);

      if (Number.isFinite(milliseconds)) {
        this.serverOffsetMs = milliseconds - Date.now();
        return;
      }
    }
  }

  sentPrice(orderId: number): number | undefined {
    return this.sentPrices.get(orderId);
  }

  money(value: number): string {
    return Number(value).toLocaleString(this.lang.locale(), {
      maximumFractionDigits: 2,
    });
  }

  distance(value: number): string {
    return Number(value).toLocaleString(this.lang.locale(), {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }

  requestedTime(order: AvailableHomeOrder): string {
    if (!order.requestedStartAt) return 'Dès que possible';

    const date = new Date(order.requestedStartAt);
    if (Number.isNaN(date.getTime())) return 'Horaire indisponible';

    return new Intl.DateTimeFormat(this.lang.locale(), {
      timeZone: 'Africa/Casablanca',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }

  trackOrder(_index: number, order: AvailableHomeOrder): number {
    return order.id;
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0:
          return 'Impossible de contacter le serveur. Vérifie ta connexion.';
        case 401:
          return 'Session expirée ou invalide. Déconnecte-toi puis reconnecte-toi.';
        case 403:
          return 'Accès refusé. Un compte professionnel de beauté autorisé au service à domicile est nécessaire.';
        case 404:
          return 'Demande introuvable. Actualise la liste.';
        case 409:
          return 'Cette demande a expiré, a été confirmée ou ne peut plus recevoir cette proposition.';
        default:
          return 'La demande a échoué. Réessaie.';
      }
    }

    return error instanceof Error
      ? error.message
      : 'Une erreur est survenue.';
  }
}