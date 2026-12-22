import { TrPipe } from '../../../shared/tr.pipe';
import { Component, ElementRef, Input, OnChanges, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import {
  BehaviorSubject,
  EMPTY,
  Subject,
  catchError,
  exhaustMap,
  filter,
  finalize,
  merge,
  switchMap,
  takeUntil,
  timer,
} from 'rxjs';
import * as L from 'leaflet';

import { BarberHomeOrdersService } from '../../../core/services/barber-home-orders.service';
import { LanguageService } from '../../../core/services/language.service';
import { HomeOrderResponse } from '../../../core/services/home-order.service';

@Component({
  selector: 'app-barber-assigned-jobs',
  standalone: true,
  imports: [CommonModule, FormsModule, TrPipe],
  template: `
    <section class="assigned">
      <header>
        <div>
          <span class="eyebrow">{{ 'CHOIX DES CLIENTS' | tr }}</span>
          <h2>{{ 'Mes prestations' | tr }}</h2>
        </div>

        <button
          type="button"
          [disabled]="loading || blocked"
          (click)="refresh()"
        >
          {{ (loading ? 'Actualisation…' : 'Actualiser') | tr }}
        </button>
      </header>

      <p class="error" *ngIf="error" role="alert">{{ error | tr }}</p>

      <p class="hint" *ngIf="!loaded && !error">
        
        {{ 'Recherche des prestations attribuées…' | tr }}
      </p>

      <p class="hint" *ngIf="loaded && orders.length === 0 && !error">
        
        {{ 'Aucun client ne t’a encore attribué de prestation. Dès qu’un client choisit ton offre, elle apparaîtra ici.' | tr }}
      </p>

      <button
        type="button"
        class="job-row"
        *ngFor="let order of orders; trackBy: trackOrder"
        [class.selected]="selected?.id === order.id"
        [attr.aria-pressed]="selected?.id === order.id"
        (click)="select(order)"
      >
        <span>
          <strong>{{ order.clientName }}</strong>
          <small>{{ order.serviceDescription }}</small>
        </span>
        <span class="status">{{ statusLabel(order) | tr }}</span>
      </button>

      <article class="details" *ngIf="selected as order">
        <div class="detail-heading">
          <div>
            <span class="hint">{{ 'Prestation #' | tr }}{{ order.id }}</span>
            <h3>{{ order.serviceDescription }}</h3>
          </div>
          <strong class="price">
            {{ order.agreedPrice | number:'1.0-2' }} MAD
          </strong>
        </div>

        <p class="confirmed" *ngIf="order.status === 'CONFIRMED'">
          ✓ {{ order.clientName }} {{ 'a choisi ta proposition' | tr }}
        </p>

        <p class="hint">
          
          {{ 'Horaire souhaité · Maroc :' | tr }}
          <strong>{{ requestedTime(order) }}</strong>
        </p>

        <ng-container *ngIf="isActive(order)">
          <p class="address" *ngIf="order.address">
            {{ order.address }}
          </p>

          <p class="hint" *ngIf="order.note">
            {{ 'Indications du client :' | tr }} {{ order.note }}
          </p>

          <ng-container *ngIf="hasCoordinates(order); else missingLocation">
            <div
              #destinationMap
              class="destination-map"
              role="region"
              [attr.aria-label]="'Lieu de la prestation confirmé par le client' | tr"
            ></div>

            <label class="travel-label" for="home-travel-mode">
              
              {{ 'Déplacement' | tr }}
            </label>

            <select id="home-travel-mode" [(ngModel)]="travelMode">
              <option value="driving">{{ 'En voiture' | tr }}</option>
              <option value="walking">{{ 'À pied' | tr }}</option>
            </select>

            <a
              class="route-button"
              [href]="directionsUrl(order)"
              target="_blank"
              rel="noopener noreferrer"
            >
              
              {{ 'Voir l’itinéraire dans Google Maps' | tr }}
            </a>
          </ng-container>

          <ng-template #missingLocation>
            <p class="location-warning">
              
              {{ 'Ce client a indiqué une adresse sans position sur la carte. L’itinéraire précis n’est pas encore disponible.' | tr }}
            </p>
          </ng-template>
        </ng-container>
      </article>

      <nav class="pagination" *ngIf="totalPages > 1" [attr.aria-label]="'Prestations' | tr">
        <button
          type="button"
          [disabled]="loading || blocked || page === 0"
          (click)="changePage(page - 1)"
        >{{ 'Précédent' | tr }}</button>

        <span>{{ page + 1 }} / {{ totalPages }}</span>

        <button
          type="button"
          [disabled]="loading || blocked || page + 1 >= totalPages"
          (click)="changePage(page + 1)"
        >{{ 'Suivant' | tr }}</button>
      </nav>
    </section>
  `,
  styles: [`
    /* Les titres du site sont noirs par défaut : ici le fond est sombre. */
    h2, h3, strong, .service { color: inherit; }

    :host { display: block; }
    .assigned {
      margin-bottom: 24px; padding: 18px;
      background: #19232a; border: 1px solid #3b5966;
      border-radius: 22px; color: #f7f7fa;
    }
    header, .detail-heading, .pagination {
      display: flex; align-items: center;
      justify-content: space-between; gap: 12px;
    }
    .eyebrow {
      color: #99dbc4; font-size: 10px;
      font-weight: 800; letter-spacing: 1px;
    }
    h2 { margin: 7px 0 0; font-size: 21px; }
    h3 { margin: 7px 0; font-size: 17px; overflow-wrap: anywhere; }
    button, select, .route-button {
      min-height: 44px; border: 0; border-radius: 12px;
      padding: 10px 12px; font: inherit; font-size: 12px;
    }
    button {
      cursor: pointer; color: white; background: #304450;
    }
    button:disabled { opacity: .45; cursor: default; }
    button:focus-visible, a:focus-visible, select:focus-visible {
      outline: 2px solid #95cfff; outline-offset: 3px;
    }
    .hint {
      color: #b5c4ce; font-size: 12px; line-height: 1.6;
    }
    .job-row {
      display: flex; align-items: center;
      justify-content: space-between; gap: 12px;
      width: 100%; margin-top: 12px; text-align: left;
      background: #23333e; border: 1px solid #405563;
    }
    .job-row.selected { border-color: #8cddc0; }
    .job-row > span:first-child { min-width: 0; }
    .job-row strong, .job-row small {
      display: block; overflow-wrap: anywhere;
    }
    .job-row small {
      margin-top: 5px; color: #b5c4ce; line-height: 1.5;
    }
    .status {
      flex-shrink: 0; font-size: 10px; color: #a4ead0;
    }
    .details {
      margin-top: 18px; padding-top: 16px;
      border-top: 1px solid #405563;
    }
    .detail-heading { align-items: flex-start; flex-wrap: wrap; }
    .price { color: #a4ead0; font-size: 19px; }
    .confirmed {
      background: #254237; color: #b2f0d7;
      border-radius: 12px; padding: 12px;
      font-size: 13px; line-height: 1.6;
    }
    .address {
      font-size: 14px; line-height: 1.6; overflow-wrap: anywhere;
    }
    .destination-map {
      height: 230px; margin: 16px 0;
      border-radius: 15px; overflow: hidden;
      position: relative; z-index: 0; background: #dbe5ec;
    }
    .travel-label {
      display: block; font-size: 12px; margin-bottom: 7px;
    }
    select {
      box-sizing: border-box; width: 100%;
      color: white; background: #304450;
    }
    .route-button {
      display: flex; align-items: center; justify-content: center;
      box-sizing: border-box; width: 100%; margin-top: 12px;
      text-align: center; text-decoration: none;
      background: #95cfff; color: #102337; font-weight: 800;
    }
    .error, .location-warning {
      padding: 12px; border-radius: 12px; font-size: 12px;
      line-height: 1.6;
    }
    .error { color: #ffd0d0; background: #4a2b31; }
    .location-warning { color: #ffe0a8; background: #443924; }
    .pagination { margin-top: 18px; font-size: 12px; }
  `],
})
export class BarberAssignedJobsComponent
  implements OnInit, OnChanges, OnDestroy {
  private readonly lang = inject(LanguageService);
  private api = inject(BarberHomeOrdersService);


  @Input() active = false;

  orders: HomeOrderResponse[] = [];
  selected: HomeOrderResponse | null = null;

  page = 0;
  totalPages = 0;
  loading = false;
  loaded = false;
  blocked = false;
  error = '';
  travelMode: 'driving' | 'walking' = 'driving';

  private readonly active$ = new BehaviorSubject<boolean>(false);
  private readonly refresh$ = new Subject<void>();
  private readonly stop$ = new Subject<void>();

  private host?: HTMLElement;
  private map?: L.Map;
  private marker?: L.CircleMarker;
  private resize?: ResizeObserver;
  private frame?: number;

  @ViewChild('destinationMap')
  set destinationMap(element: ElementRef<HTMLDivElement> | undefined) {
    this.removeMap();
    this.host = element?.nativeElement;
    this.scheduleMap();
  }

  ngOnChanges(): void {
    if (this.active) {
      this.blocked = false;
    } else {
      // Les données privées ne restent pas affichées hors de cette page.
      this.orders = [];
      this.selected = null;
      this.loaded = false;
      this.removeMap();
    }

    this.active$.next(this.active);
  }

  ngOnInit(): void {
    /*
     * L'entrée active pilote donc les requêtes, pas seulement OnDestroy.
     */
    this.active$
      .pipe(
        switchMap((active) => {
          if (!active) return EMPTY;

          return merge(timer(0, 8000), this.refresh$).pipe(
            filter(() => !this.blocked && !document.hidden),
            exhaustMap(() => {
              this.loading = true;

              return this.api.getMine(this.page).pipe(
                catchError((error: unknown) => {
                  this.handleError(error);
                  return EMPTY;
                }),
                finalize(() => {
                  this.loading = false;
                })
              );
            })
          );
        }),
        takeUntil(this.stop$)
      )
      .subscribe((result) => {
        this.orders = result.content;
        this.page = result.number;
        this.totalPages = result.totalPages;
        this.loaded = true;
        this.error = '';

        const previousId = this.selected?.id;

        this.selected = this.orders.find(
          (order) => order.id === previousId
        ) ?? this.orders.find(
          (order) => this.isActive(order)
        ) ?? null;

        this.scheduleMap();
      });
  }

  ngOnDestroy(): void {
    this.stop$.next();
    this.stop$.complete();
    this.active$.complete();
    this.removeMap();
  }

  refresh(): void {
    this.refresh$.next();
  }

  changePage(page: number): void {
    if (this.loading || page < 0 || page >= this.totalPages) return;

    this.page = page;
    this.selected = null;
    this.refresh();
  }

  select(order: HomeOrderResponse): void {
    this.selected = order;
    this.scheduleMap();
  }

  isActive(order: HomeOrderResponse): boolean {
    return order.status === 'CONFIRMED'
      || order.status === 'IN_PROGRESS';
  }

  hasCoordinates(order: HomeOrderResponse): boolean {
    return order.latitude != null
      && order.longitude != null
      && Number.isFinite(order.latitude)
      && Number.isFinite(order.longitude)
      && Math.abs(order.latitude) <= 90
      && Math.abs(order.longitude) <= 180;
  }

  directionsUrl(order: HomeOrderResponse): string {
    if (!this.isActive(order) || !this.hasCoordinates(order)) {
      return '';
    }

    /*
     * Aucun token ni identifiant client n'est transmis à Google Maps.
     * Le point de départ sera choisi par Google Maps sur l'appareil.
     */
    const params = new URLSearchParams({
      api: '1',
      destination: `${order.latitude},${order.longitude}`,
      travelmode: this.travelMode,
      dir_action: 'navigate',
    });

    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  requestedTime(order: HomeOrderResponse): string {
    if (!order.requestedStartAt) return 'Dès que possible';

    const date = new Date(order.requestedStartAt);

    if (Number.isNaN(date.getTime())) return 'Horaire indisponible';

    return new Intl.DateTimeFormat(this.lang.locale(), {
      timeZone: 'Africa/Casablanca',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }

  statusLabel(order: HomeOrderResponse): string {
    switch (order.status) {
      case 'CONFIRMED': return 'Confirmée';
      case 'IN_PROGRESS': return 'En cours';
      case 'COMPLETED': return 'Terminée';
      case 'CANCELLED_BY_CLIENT': return 'Annulée par le client';
      case 'CANCELLED_BY_BARBER': return 'Annulée';
      default: return 'Historique';
    }
  }

  trackOrder(_index: number, order: HomeOrderResponse): number {
    return order.id;
  }

  private scheduleMap(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);

    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      this.renderMap();
    });
  }

  private renderMap(): void {
    const order = this.selected;

    if (!this.active || !this.host || !order
        || !this.isActive(order) || !this.hasCoordinates(order)) {
      this.removeMap();
      return;
    }

    const point: L.LatLngExpression = [
      order.latitude!,
      order.longitude!,
    ];

    if (!this.map) {
      this.map = L.map(this.host, {
        scrollWheelZoom: false,
      }).setView(point, 16);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(this.map);

      this.marker = L.circleMarker(point, {
        radius: 10,
        color: '#ffffff',
        weight: 3,
        fillColor: '#168aff',
        fillOpacity: 1,
      }).addTo(this.map);

      this.marker.bindTooltip('Lieu de la prestation');

      this.resize = new ResizeObserver(() => {
        this.map?.invalidateSize({ animate: false });
      });
      this.resize.observe(this.host);
    } else {
      const previous = this.marker?.getLatLng();
      const next = L.latLng(order.latitude!, order.longitude!);

      if (!previous || !previous.equals(next)) {
        this.marker?.setLatLng(next);
        this.map.setView(next, 16);
      }
    }

    this.map.invalidateSize({ animate: false });
  }

  private removeMap(): void {
    if (this.frame !== undefined) {
      cancelAnimationFrame(this.frame);
      this.frame = undefined;
    }

    this.resize?.disconnect();
    this.resize = undefined;
    this.map?.remove();
    this.map = undefined;
    this.marker = undefined;
  }

  private handleError(error: unknown): void {
    if (error instanceof HttpErrorResponse) {
      if ([401, 403, 404].includes(error.status)) {
        this.blocked = true;
        this.orders = [];
        this.selected = null;
        this.removeMap();
      }

      switch (error.status) {
        case 401:
          this.error = 'Session expirée. Reconnecte-toi.';
          return;
        case 403:
          this.error = 'Un compte professionnel de beauté est nécessaire.';
          return;
        case 404:
          this.error = 'Service momentanément indisponible. Réessaie plus tard.';
          return;
        default:
          this.error = 'Impossible d’actualiser les prestations. Vérifie la connexion.';
          return;
      }
    }

    this.error = error instanceof Error
      ? error.message
      : 'Impossible de charger les prestations.';
  }
}