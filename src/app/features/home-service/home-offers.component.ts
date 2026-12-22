import { TrPipe } from '../../shared/tr.pipe';
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  EMPTY,
  Subject,
  catchError,
  exhaustMap,
  filter,
  finalize,
  forkJoin,
  merge,
  takeUntil,
  timer,
} from 'rxjs';

import { LanguageService } from '../../core/services/language.service';
import {
  HomeOfferResponse,
  HomeOrderResponse,
  HomeOrderService,
} from '../../core/services/home-order.service';

/*
 * Informations publiques ajoutées à la réponse backend.
 * Les champs restent facultatifs pour gérer un profil incomplet.
 */
type OfferCard = HomeOfferResponse & {
  barberPhotoUrl?: string | null;
  barberAverageRating?: number | null;
  barberReviewCount?: number | null;
  barberCompletedServices?: number | null;
};

@Component({
  selector: 'app-home-offers',
  standalone: true,
  imports: [CommonModule, TrPipe],
  template: `
    <div class="heading">
      <div>
        <p class="eyebrow">{{ 'SERVICE À DOMICILE' | tr }}</p>
        <h2>{{ statusTitle | tr }}</h2>
      </div>
      <span class="reference">#{{ order.id }}</span>
    </div>

    <p class="service">{{ order.serviceDescription }}</p>

    <div class="summary">
      <div>
        <span>{{ (order.agreedPrice != null ? 'Prix convenu' : 'Ton budget') | tr }}</span>
        <strong>
          {{ (order.agreedPrice ?? order.proposedPrice) | number:'1.0-2' }}
          <small>MAD</small>
        </strong>
      </div>
      <div>
        <span>{{ 'Horaire souhaité · Maroc' | tr }}</span>
        <strong class="schedule">{{ requestedTime | tr }}</strong>
      </div>
    </div>

    <section
      class="countdown"
      [class.urgent]="remainingSeconds <= 60"
      *ngIf="order.status === 'OPEN' && order.expiresAt"
      [attr.aria-label]="'Temps restant pour choisir un professionnel de beauté' | tr"
    >
      <div>
        <strong>{{ 'Temps pour choisir un professionnel de beauté' | tr }}</strong>
        <p>
          {{ (deadlineReached ? 'Délai écoulé. Vérification de la demande…' : 'Choisis une proposition avant la fin du délai.') | tr }}
        </p>
      </div>
      <span class="countdown-time">{{ remainingLabel }}</span>
    </section>

    <p
      class="message error"
      *ngIf="order.status === 'EXPIRED'"
      role="status"
    >
      
      {{ 'Aucun professionnel de beauté n’a été confirmé avant la fin du délai de recherche (6 minutes maximum). Ferme le suivi pour lancer une nouvelle demande.' | tr }}
    </p>

    <p class="message error" *ngIf="error" role="alert">
      {{ error | tr }}
    </p>

    <p class="message success" *ngIf="success" role="status">
      {{ success | tr }}
    </p>

    <ng-container *ngIf="order.status === 'OPEN'">
      <div class="offers-heading">
        <h3>{{ 'Propositions des professionnels de beauté' | tr }}</h3>
        <button
          type="button"
          class="secondary compact"
          [disabled]="loading || busy || blocked"
          (click)="refresh()"
        >
          {{ (loading ? 'Actualisation…' : 'Actualiser') | tr }}
        </button>
      </div>

      <p class="hint" *ngIf="!loaded">
        
        {{ 'Chargement des propositions…' | tr }}
      </p>

      <div class="waiting" *ngIf="loaded && pendingOffers.length === 0">
        <strong>{{ 'En attente de propositions' | tr }}</strong>
        <p>{{ 'Les offres reçues apparaîtront ici. Tu choisiras ton professionnel de beauté.' | tr }}</p>
      </div>
    </ng-container>

    <article
      class="offer"
      *ngFor="let offer of visibleOffers; trackBy: trackOffer"
      [class.chosen]="offer.status === 'ACCEPTED'"
    >
      <div class="profile">
        <img
          *ngIf="offer.barberPhotoUrl && !failedImages.has(offer.barberId); else initials"
          [src]="offer.barberPhotoUrl"
          [alt]="'Photo de {name}' | tr:{ name: offer.barberName }"
          referrerpolicy="no-referrer"
          (error)="failedImages.add(offer.barberId)"
        />

        <ng-template #initials>
          <div class="avatar" aria-hidden="true">
            {{ initial(offer.barberName) }}
          </div>
        </ng-template>

        <div class="identity">
          <h3>{{ offer.barberName }}</h3>

          <p class="rating" *ngIf="
            (offer.barberReviewCount ?? 0) > 0
            && offer.barberAverageRating != null;
            else noReviews
          ">
            ★ {{ offer.barberAverageRating | number:'1.1-1' }}
            <span>· {{ offer.barberReviewCount }} {{ 'avis' | tr }}</span>
          </p>

          <ng-template #noReviews>
            <p class="muted">{{ 'Pas encore de note' | tr }}</p>
          </ng-template>

          <p class="muted">
            {{ offer.barberCompletedServices ?? 0 }}
            {{ 'prestation(s) terminée(s) sur CutCut' | tr }}
          </p>
        </div>
      </div>

      <div class="offer-price">
        <span>{{ 'Son prix' | tr }}</span>
        <strong>
          {{ offer.price | number:'1.0-2' }} <small>MAD</small>
        </strong>
      </div>

      <p class="offer-message" *ngIf="offer.message">
        {{ offer.message }}
      </p>

      <p class="accepted" *ngIf="offer.status === 'ACCEPTED'">
        
        {{ '✓ Tu as choisi ce professionnel de beauté' | tr }}
      </p>

      <button
        type="button"
        class="primary full"
        *ngIf="order.status === 'OPEN' && selectedId !== offer.id"
        [disabled]="busy || loading || blocked || deadlineReached"
        (click)="selectOffer(offer)"
      >
        
        {{ 'Choisir ce professionnel de beauté' | tr }}
      </button>

      <div
        class="confirmation"
        *ngIf="order.status === 'OPEN' && selectedId === offer.id"
      >
        <p>
          {{ 'Confirmer' | tr }} {{ offer.barberName }} {{ 'pour' | tr }}
          <strong>{{ offer.price | number:'1.0-2' }} MAD</strong> ?
        </p>

        <div class="actions">
          <button
            type="button"
            class="secondary"
            [disabled]="busy"
            (click)="selectedId = null"
          >
            
            {{ 'Retour' | tr }}
          </button>
          <button
            type="button"
            class="primary"
            [disabled]="busy || loading || blocked || deadlineReached"
            (click)="accept(offer)"
          >
            {{ (busy ? 'Confirmation…' : 'Confirmer mon choix') | tr }}
          </button>
        </div>
      </div>
    </article>

    <p class="hint" *ngIf="order.status === 'CONFIRMED'">
      
      {{ 'Le professionnel de beauté est sélectionné. Confirme les détails de l’horaire avec lui.' | tr }}
    </p>

    <div class="footer" *ngIf="canCancel">
      <button
        type="button"
        class="cancel full"
        *ngIf="!confirmCancel"
        [disabled]="busy || blocked"
        (click)="confirmCancel = true; selectedId = null"
      >
        
        {{ 'Annuler ma demande' | tr }}
      </button>

      <div *ngIf="confirmCancel">
        <p>{{ 'Veux-tu annuler cette demande ?' | tr }}</p>
        <div class="actions">
          <button
            type="button"
            class="secondary"
            [disabled]="busy"
            (click)="confirmCancel = false"
          >
            
            {{ 'Garder ma demande' | tr }}
          </button>
          <button
            type="button"
            class="cancel"
            [disabled]="busy || blocked"
            (click)="cancel()"
          >
            {{ (busy ? 'Annulation…' : 'Confirmer l’annulation') | tr }}
          </button>
        </div>
      </div>
    </div>

    <button
      type="button"
      class="secondary full footer"
      *ngIf="isTerminal"
      (click)="dismissed.emit()"
    >
      
      {{ 'Fermer le suivi' | tr }}
    </button>
  `,
  styles: [`
    /* Les titres du site sont noirs par défaut : ici le fond est sombre. */
    h2, h3, strong, .service { color: inherit; }

    :host { display: block; color: #f8fafc; }

    .countdown {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-top: 16px;
      padding: 15px;
      border: 1px solid #477497;
      border-radius: 16px;
      background: #20384b;
    }

    .countdown strong {
      font-size: 12px;
    }

    .countdown p {
      margin: 6px 0 0;
      color: #c3d5e5;
      font-size: 11px;
      line-height: 1.5;
    }

    .countdown-time {
      flex-shrink: 0;
      color: #a8dcff;
      font-size: 30px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }

    .countdown.urgent {
      border-color: #a76b45;
      background: #473328;
    }

    .countdown.urgent .countdown-time {
      color: #ffd09a;
    }
    .heading, .profile, .offers-heading, .offer-price {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px;
    }
    h2, h3, p { margin-top: 0; }
    h2 { margin-bottom: 0; font-size: 21px; }
    .eyebrow {
      margin-bottom: 6px; font-size: 10px; letter-spacing: 1px;
      color: #95cfff; font-weight: 800;
    }
    .reference, .muted, .hint, .summary span, .offer-price > span {
      color: #b1bdcc;
    }
    .reference { font-size: 12px; }
    .service {
      margin: 20px 0 14px; font-size: 17px; font-weight: 700;
      overflow-wrap: anywhere;
    }
    .summary {
      display: grid; grid-template-columns: 1fr 1fr; gap: 14px;
      padding: 14px; background: #252d38; border-radius: 15px;
    }
    .summary span { display: block; font-size: 11px; }
    .summary strong { display: block; margin-top: 7px; font-size: 23px; }
    small { font-size: 11px; }
    .summary .schedule { font-size: 13px; line-height: 1.5; }
    .offers-heading { margin: 24px 0 14px; }
    .offers-heading h3 { margin: 0; font-size: 15px; }
    .waiting {
      padding: 22px 14px; text-align: center; background: #202731;
      border: 1px dashed #4a596a; border-radius: 16px;
    }
    .waiting p, .hint { font-size: 12px; line-height: 1.6; margin: 12px 0; }
    .offer {
      margin-top: 14px; padding: 16px; border: 1px solid #445265;
      border-radius: 18px; background: #202731;
    }
    .offer.chosen { border-color: #71d8b0; }
    .profile { justify-content: flex-start; align-items: flex-start; }
    .profile img, .avatar {
      flex-shrink: 0; width: 56px; height: 56px; border-radius: 16px;
      object-fit: cover;
    }
    .avatar {
      display: grid; place-items: center; background: #344b65;
      color: #cce8ff; font-size: 23px; font-weight: 800;
    }
    .identity { min-width: 0; }
    .identity h3 { margin: 0 0 6px; font-size: 16px; overflow-wrap: anywhere; }
    .rating { color: #ffd16c; font-size: 13px; margin-bottom: 5px; }
    .rating span { color: #b1bdcc; }
    .muted { margin: 5px 0 0; font-size: 11px; line-height: 1.5; }
    .offer-price { margin: 18px 0; }
    .offer-price > span { font-size: 12px; }
    .offer-price strong { font-size: 25px; }
    .offer-message { font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }
    button {
      min-height: 44px; border: 0; border-radius: 12px; padding: 10px 12px;
      font: inherit; font-size: 12px; font-weight: 750; cursor: pointer;
    }
    button:disabled { opacity: .45; cursor: default; }
    button:focus-visible { outline: 2px solid #95cfff; outline-offset: 3px; }
    .primary { background: #95cfff; color: #102337; }
    .secondary { background: #344153; color: white; }
    .cancel { border: 1px solid #8a535a; background: transparent; color: #ffc5ca; }
    .full { width: 100%; }
    .compact { min-height: 38px; font-size: 11px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    .actions button { flex: 1 1 110px; }
    .confirmation { padding-top: 12px; border-top: 1px solid #445265; }
    .confirmation p, .footer p { font-size: 13px; line-height: 1.6; }
    .footer { margin-top: 20px; }
    .message { margin: 14px 0; padding: 12px; border-radius: 12px;
      font-size: 12px; line-height: 1.6; }
    .error { color: #ffd0d0; background: #4a2b31; }
    .success, .accepted { color: #a4edcd; }
    .success { background: #244136; }
    .accepted { margin: 12px 0 0; font-size: 13px; font-weight: 700; }
    @media (max-width: 360px) {
      .summary { grid-template-columns: 1fr; }
      .offers-heading { flex-wrap: wrap; }
    }
  `],
})
export class HomeOffersComponent implements OnInit, OnDestroy {
  private readonly lang = inject(LanguageService);
  private api = inject(HomeOrderService);

  @Input({ required: true }) order!: HomeOrderResponse;

  @Output() updated = new EventEmitter<HomeOrderResponse>();
  @Output() dismissed = new EventEmitter<void>();

  offers: OfferCard[] = [];
  selectedId: number | null = null;
  confirmCancel = false;
  loading = false;
  loaded = false;
  busy = false;
  blocked = false;
  error = '';
  success = '';

  readonly failedImages = new Set<number>();

  private currentTime = Date.now();
  private serverOffset = 0;

  /*
   * Recalcule depuis l'échéance absolue :
   * le compteur reste correct si les timers sont ralentis.
   */
  get remainingSeconds(): number {
    if (!this.order.expiresAt) return 0;

    const deadline = Date.parse(this.order.expiresAt);

    if (!Number.isFinite(deadline)) return 0;

    return Math.max(
      0,
      Math.ceil(
        (deadline - (this.currentTime + this.serverOffset)) / 1000
      )
    );
  }

  get remainingLabel(): string {
    const seconds = this.remainingSeconds;

    return String(Math.floor(seconds / 60)).padStart(2, '0')
      + ':'
      + String(seconds % 60).padStart(2, '0');
  }

  get deadlineReached(): boolean {
    return this.order.status === 'OPEN'
      && !!this.order.expiresAt
      && this.remainingSeconds === 0;
  }

  private syncClock(order: HomeOrderResponse): void {
    this.currentTime = Date.now();

    if (order.serverNow) {
      const serverTime = Date.parse(order.serverNow);

      if (Number.isFinite(serverTime)) {
        this.serverOffset = serverTime - this.currentTime;
      }
    }
  }

  private readonly stop$ = new Subject<void>();
  private readonly refresh$ = new Subject<void>();

  // Invalide les lectures commencées avant une confirmation/annulation.
  private revision = 0;

  get pendingOffers(): OfferCard[] {
    return this.offers.filter((offer) => offer.status === 'PENDING');
  }

  get visibleOffers(): OfferCard[] {
    return (this.order.status === 'OPEN' && !this.deadlineReached)
      ? this.pendingOffers
      : this.offers.filter((offer) => offer.status === 'ACCEPTED');
  }

  get canCancel(): boolean {
    return (this.order.status === 'OPEN' && !this.deadlineReached)
      || this.order.status === 'CONFIRMED';
  }

  get isTerminal(): boolean {
    return this.order.status === 'EXPIRED'
      || this.order.status === 'COMPLETED'
      || this.order.status === 'CANCELLED_BY_CLIENT'
      || this.order.status === 'CANCELLED_BY_BARBER';
  }

  get statusTitle(): string {
    switch (this.order.status) {
      case 'EXPIRED': return 'Recherche expirée';
      case 'OPEN': return 'Choisis ton professionnel de beauté';
      case 'CONFIRMED': return 'Ton professionnel de beauté est confirmé';
      case 'IN_PROGRESS': return 'Prestation en cours';
      case 'COMPLETED': return 'Prestation terminée';
      case 'CANCELLED_BY_CLIENT': return 'Demande annulée';
      case 'CANCELLED_BY_BARBER': return 'Annulée par le professionnel de beauté';
      default: return 'Suivi de ta demande';
    }
  }

  get requestedTime(): string {
    if (!this.order.requestedStartAt) {
      return 'Dès que possible';
    }

    const date = new Date(this.order.requestedStartAt);

    if (Number.isNaN(date.getTime())) {
      return 'Horaire indisponible';
    }

    return new Intl.DateTimeFormat(this.lang.locale(), {
      timeZone: 'Africa/Casablanca',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }

  ngOnInit(): void {
    this.syncClock(this.order);

    timer(0, 1000)
      .pipe(takeUntil(this.stop$))
      .subscribe(() => {
        this.currentTime = Date.now();
      });
    /*
     * Pas de requêtes superposées.
     * Le suivi s'arrête quand le composant quitte l'écran.
     * Les nouvelles tentatives automatiques cessent en cas de 401/404.
     */
    merge(timer(0, 8000), this.refresh$)
      .pipe(
        filter(() =>
          !this.busy
          && !this.blocked
          && !this.isTerminal
          && !document.hidden
        ),
        exhaustMap(() => {
          const revision = this.revision;
          this.loading = true;

          return forkJoin({
            order: this.api.get(this.order.id),
            offers: this.api.getOffers(this.order.id),
          }).pipe(
            filter(() => revision === this.revision && !this.busy),
            // Conserve la boucle après une erreur réseau temporaire.
            catchError((error: unknown) => {
              if (revision === this.revision) {
                this.handleError(error);
              }
              return EMPTY;
            }),
            finalize(() => {
              this.loading = false;
            })
          );
        }),
        takeUntil(this.stop$)
      )
      .subscribe(({ order, offers }) => {
        /*
         * Si le prix change pendant le choix, demande au client
         * de sélectionner à nouveau l'offre affichée.
         */
        if (this.selectedId !== null) {
          const before = this.offers.find(
            (offer) => offer.id === this.selectedId
          );
          const after = offers.find(
            (offer) => offer.id === this.selectedId
          );

          if (!after || !before
              || Number(before.price) !== Number(after.price)
              || after.status !== 'PENDING') {
            this.selectedId = null;
          }
        }

        this.syncClock(order);
        this.order = order;
        this.offers = offers;
        this.loaded = true;
        this.error = '';
        this.updated.emit(order);
      });
  }

  ngOnDestroy(): void {
    this.stop$.next();
    this.stop$.complete();
  }

  refresh(): void {
    this.refresh$.next();
  }

  selectOffer(offer: OfferCard): void {
    if (this.busy || this.loading || this.blocked || this.deadlineReached) return;

    this.selectedId = offer.id;
    this.confirmCancel = false;
    this.error = '';
    this.success = '';
  }

  accept(offer: OfferCard): void {
    if (this.busy || this.loading || this.blocked
        || this.deadlineReached
        || this.order.status !== 'OPEN'
        || offer.status !== 'PENDING'
        || this.selectedId !== offer.id) return;

    this.busy = true;
    this.revision++;
    this.error = '';
    this.success = '';

    this.api.acceptOffer(this.order.id, offer.id)
      .pipe(
        takeUntil(this.stop$),
        finalize(() => {
          this.busy = false;
        })
      )
      .subscribe({
        next: (accepted) => {
          /*
           * Le prix et le barbier confirmés viennent de la réponse
           * serveur. Aucun succès n'est affiché avant cette réponse.
           */
          this.offers = this.offers.map((item) =>
            item.id === accepted.id
              ? { ...item, ...accepted }
              : {
                  ...item,
                  status: item.status === 'PENDING'
                    ? 'REJECTED' as const
                    : item.status,
                }
          );

          this.order = {
            ...this.order,
            barberId: accepted.barberId,
            barberName: accepted.barberName,
            agreedPrice: accepted.price,
            status: 'CONFIRMED',
          };

          this.selectedId = null;
          this.success = 'Ton choix a été enregistré.';
          this.updated.emit(this.order);
        },
        error: (error: unknown) => {
          this.selectedId = null;
          this.handleError(error);
        },
      });
  }

  cancel(): void {
    if (this.busy || this.blocked || !this.canCancel) return;

    this.busy = true;
    this.revision++;
    this.error = '';

    this.api.cancel(this.order.id)
      .pipe(
        takeUntil(this.stop$),
        finalize(() => {
          this.busy = false;
        })
      )
      .subscribe({
        next: () => {
          this.order = {
            ...this.order,
            status: 'CANCELLED_BY_CLIENT',
          };
          this.updated.emit(this.order);
          this.dismissed.emit();
        },
        error: (error: unknown) => {
          this.confirmCancel = false;
          this.handleError(error);
        },
      });
  }

  initial(name: string): string {
    return name.trim().charAt(0).toUpperCase() || '?';
  }

  trackOffer(_index: number, offer: OfferCard): number {
    return offer.id;
  }

  private handleError(error: unknown): void {
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 401:
          this.blocked = true;
          this.error = 'Session expirée. Déconnecte-toi puis reconnecte-toi.';
          return;
        case 403:
          this.blocked = true;
          this.error = 'Ce compte ne peut pas consulter cette demande.';
          return;
        case 404:
          this.blocked = true;
          this.error = 'Cette demande est introuvable pour ton compte.';
          return;
        case 409:
          this.error =
            'La demande a changé. Actualise les offres avant de choisir.';
          return;
        case 0:
          this.error =
            'Connexion impossible. Vérifie ta connexion puis réessaie.';
          return;
        default:
          this.error = 'Impossible de terminer cette action. Réessaie.';
          return;
      }
    }

    this.error = error instanceof Error
      ? error.message
      : 'Une erreur est survenue.';
  }
}