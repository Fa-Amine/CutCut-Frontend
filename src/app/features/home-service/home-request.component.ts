import { TrPipe } from '../../shared/tr.pipe';
import { DEFAULT_CENTER, addMapTiles } from '../../shared/map-tiles';
import { LocationService } from '../../core/services/location.service';
import {
  Component,
  ElementRef,
  EventEmitter,
  NgZone,
  OnDestroy,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';
import * as L from 'leaflet';
import {
  HomeOrderService,
  HomeOrderResponse,
} from '../../core/services/home-order.service';

type LocationChoice = 'gps' | 'map' | 'address';

@Component({
  selector: 'app-home-request',
  standalone: true,
  imports: [CommonModule, FormsModule, TrPipe],
  template: `
    <section
      class="wizard"
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-title"
    >
      <header>
        <div>
          <p class="eyebrow">{{ 'SERVICE À DOMICILE ·' | tr }} {{ step }} / 5</p>
          <h2 id="request-title">{{ titles[step - 1] | tr }}</h2>
        </div>

        <button
          type="button"
          class="icon-button"
          [attr.aria-label]="'Fermer' | tr"
          [disabled]="sending"
          (click)="closed.emit()"
        >✕</button>
      </header>

      <div
        class="progress"
        role="progressbar"
        [attr.aria-label]="'Progression du formulaire' | tr"
        [attr.aria-valuenow]="step"
        aria-valuemin="1"
        aria-valuemax="5"
      >
        <span [style.width.%]="step * 20"></span>
      </div>

      <main #requestBody>
        <ng-container [ngSwitch]="step">
          <section *ngSwitchCase="1">
            <p class="intro">{{ 'De quoi as-tu besoin ?' | tr }}</p>

            <div class="choices">
              <button
                type="button"
                *ngFor="let choice of services"
                [class.selected]="service === choice"
                (click)="service = choice"
              >{{ choice | tr }}</button>
            </div>

            <label for="request-service">{{ 'Ta prestation' | tr }}</label>
            <input
              id="request-service"
              [(ngModel)]="service"
              maxlength="200"
              [placeholder]="'Ex. coupe et taille de barbe' | tr"
            />
          </section>

          <section *ngSwitchCase="2">
            <p class="intro">
              
              {{ 'Où le professionnel de beauté doit-il venir ?' | tr }}
            </p>

            <p class="selection-hint">
              
              {{ 'Le repère permet aux professionnels proches de recevoir ta demande. Ton adresse exacte n’est visible que par celui que tu choisis.' | tr }}
            </p>

            <div class="choices" role="group" [attr.aria-label]="'Choix du lieu' | tr">
              <button
                type="button"
                [class.selected]="locationChoice === 'gps'"
                [attr.aria-pressed]="locationChoice === 'gps'"
                (click)="selectLocation('gps')"
              >
                <strong>{{ 'Ma position actuelle' | tr }}</strong>
                <small>{{ 'Utiliser le GPS, sans écrire d’adresse.' | tr }}</small>
              </button>

              <button
                type="button"
                [class.selected]="locationChoice === 'map'"
                [attr.aria-pressed]="locationChoice === 'map'"
                (click)="selectLocation('map')"
              >
                <strong>{{ 'Choisir sur la carte' | tr }}</strong>
                <small>{{ 'Placer un repère, sans activer le GPS.' | tr }}</small>
              </button>

              <button
                type="button"
                [class.selected]="locationChoice === 'address'"
                [attr.aria-pressed]="locationChoice === 'address'"
                (click)="selectLocation('address')"
              >
                <strong>{{ 'Écrire mon adresse' | tr }}</strong>
                <small>{{ 'Saisir l’adresse et placer le repère.' | tr }}</small>
              </button>
            </div>

            <div class="location-panel" *ngIf="locationChoice === 'gps'">
              <p class="help" aria-live="polite">
                {{ (locating ? 'Recherche de ta position…' : locationSelected ? 'Position obtenue. Tu peux continuer.' : 'Utilise le bouton pour obtenir ta position.') | tr }}
              </p>

              <button
                type="button"
                class="secondary wide"
                [disabled]="locating"
                (click)="useCurrentLocation()"
              >
                {{ (locating ? 'Localisation…' : 'Actualiser ma position') | tr }}
              </button>

              <p class="help">
                
                {{ 'Choisis cette option uniquement si tu es au lieu de la prestation.' | tr }}
              </p>
            </div>

            <div class="location-panel" *ngIf="locationChoice === 'map'">
              <p class="help">
                
                {{ 'Touche le lieu souhaité sur la carte. Tu peux ensuite déplacer le repère.' | tr }}
              </p>

              <div #locationMap class="location-map"></div>

              <p class="help" aria-live="polite">
                {{ (locationSelected ? 'Emplacement sélectionné. Tu peux continuer.' : 'Place un repère pour continuer.') | tr }}
              </p>
            </div>

            <div class="location-panel" *ngIf="locationChoice === 'address'">
              <label for="request-address">{{ 'Adresse complète' | tr }}</label>
              <textarea
                id="request-address"
                [(ngModel)]="address"
                maxlength="500"
                rows="3"
                autocomplete="street-address"
                [placeholder]="'Ville, quartier, rue et numéro' | tr"
              ></textarea>

              <p class="help">{{ 'Touche la carte à l’endroit de cette adresse.' | tr }}</p>
              <div #locationMap class="location-map"></div>
              <p class="help" aria-live="polite">
                {{ (locationSelected ? 'Emplacement sélectionné. Tu peux continuer.' : 'Place un repère pour continuer.') | tr }}
              </p>
            </div>

            <ng-container *ngIf="locationChoice">
              <label for="request-note">
                
                {{ 'Indications supplémentaires' | tr }}
                <span class="optional">{{ 'facultatif' | tr }}</span>
              </label>

              <textarea
                id="request-note"
                [(ngModel)]="note"
                maxlength="1000"
                rows="2"
                [placeholder]="'Étage, appartement, point de repère…' | tr"
              ></textarea>
            </ng-container>
          </section>

          <section *ngSwitchCase="3">
            <p class="intro">{{ 'Quand souhaites-tu la prestation ?' | tr }}</p>

            <div class="choices">
              <button
                type="button"
                [class.selected]="timing === 'asap'"
                (click)="timing = 'asap'"
              >{{ 'Dès que possible' | tr }}</button>

              <button
                type="button"
                [class.selected]="timing === 'scheduled'"
                (click)="timing = 'scheduled'"
              >{{ 'Choisir une date et une heure' | tr }}</button>
            </div>

            <ng-container *ngIf="timing === 'scheduled'">
              <label for="request-date">{{ 'Date souhaitée' | tr }}</label>
              <input
                id="request-date"
                type="date"
                [(ngModel)]="date"
                [min]="moroccoNow().slice(0, 10)"
              />

              <label for="request-time">{{ 'Heure souhaitée au Maroc' | tr }}</label>
              <input
                id="request-time"
                type="time"
                [(ngModel)]="time"
                step="60"
              />
            </ng-container>

            <p class="help">
              
              {{ 'L’horaire souhaité reste à confirmer avec le professionnel de beauté.' | tr }}
            </p>
          </section>

          <section *ngSwitchCase="4">
            <p class="intro">{{ 'Quel prix proposes-tu ?' | tr }}</p>

            <label for="request-price">{{ 'Prix proposé en MAD' | tr }}</label>
            <input
              id="request-price"
              type="number"
              inputmode="decimal"
              [(ngModel)]="price"
              min="0.01"
              max="99999999.99"
              step="0.01"
              placeholder="100"
            />

            <p class="help">
              
              {{ 'Le prix final sera celui de l’offre que tu accepteras.' | tr }}
            </p>
          </section>

          <section *ngSwitchCase="5">
            <p class="intro">{{ 'Vérifie les informations avant l’envoi.' | tr }}</p>

            <dl>
              <div>
                <dt>{{ 'Prestation' | tr }}</dt>
                <dd>{{ service }}</dd>
              </div>

              <div>
                <dt>{{ 'Lieu' | tr }}</dt>
                <dd>{{ locationLabel | tr }}</dd>
              </div>

              <div *ngIf="locationChoice === 'address'">
                <dt>{{ 'Adresse' | tr }}</dt>
                <dd>{{ address }}</dd>
              </div>

              <div>
                <dt>{{ 'Horaire souhaité' | tr }}</dt>
                <dd>
                  {{ timing === 'asap' ? ('Dès que possible' | tr) : ('{date} à {time} (heure du Maroc)' | tr:{ date: date, time: time }) }}
                </dd>
              </div>

              <div>
                <dt>{{ 'Prix proposé' | tr }}</dt>
                <dd>{{ price }} MAD</dd>
              </div>

              <div *ngIf="note.trim()">
                <dt>{{ 'Indications' | tr }}</dt>
                <dd>{{ note }}</dd>
              </div>
            </dl>
          </section>
        </ng-container>

        <p
          class="help"
          *ngIf="!error && validationError(step)"
        >
          {{ validationError(step) | tr }}
        </p>

        <p class="error" role="alert" *ngIf="error">
          {{ error | tr }}
        </p>
      </main>

      <footer>
        <button
          type="button"
          class="secondary"
          [disabled]="sending"
          (click)="back()"
        >
          {{ (step === 1 ? 'Fermer' : 'Retour') | tr }}
        </button>

        <button
          type="button"
          class="primary"
          [disabled]="sending || locating || !!validationError(step)"
          (click)="next()"
        >
          {{ (sending ? 'Envoi…' : step === 5 ? 'Envoyer ma demande' : 'Continuer') | tr }}
        </button>
      </footer>
    </section>
  `,
  styles: [`
    /* Les titres du site sont noirs par défaut : ici le fond est sombre. */
    h2, h3, strong, .service { color: inherit; }

    :host {
      position: fixed;
      inset: 0;
      z-index: 2000;
      display: flex;
      justify-content: center;
      align-items: stretch;
      padding:
        calc(10px + var(--safe-area-top, 0px))
        12px
        calc(88px + var(--safe-area-bottom, 0px));
      background: rgba(5, 10, 18, .72);
      box-sizing: border-box;
    }

    *, *::before, *::after { box-sizing: border-box; }

    .wizard {
      width: 100%;
      max-width: 520px;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      color: #f8fafc;
      background: #111b2a;
      border: 1px solid #334257;
      border-radius: 24px;
      box-shadow: 0 24px 70px #0007;
    }

    header {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 18px 20px;
      background: #162235;
    }

    .eyebrow {
      margin: 0 0 7px;
      color: #91d5ff;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: .1em;
    }

    h2 {
      margin: 0;
      font-size: 24px;
      font-weight: 800;
      line-height: 1.2;
    }

    .progress {
      flex: 0 0 4px;
      height: 4px;
      background: #26364c;
    }

    .progress span {
      display: block;
      height: 100%;
      background: #85d1ff;
      transition: width .2s;
    }

    main {
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      padding: 20px;
    }

    .intro {
      margin: 0 0 18px;
      color: #d0dbeb;
      font-size: 15px;
      line-height: 1.6;
    }

    .selection-hint {
      margin: 0 0 16px;
      padding: 12px 14px;
      background: #193750;
      border: 1px solid #2c5674;
      border-radius: 13px;
      color: #c1e8ff;
      font-size: 12px;
      line-height: 1.6;
    }

    label {
      display: block;
      margin: 20px 0 9px;
      font-size: 14px;
      font-weight: 700;
      line-height: 1.5;
    }

    .optional {
      margin-left: 5px;
      font-size: 11px;
      font-weight: 400;
      color: #aabbd1;
    }

    input, textarea {
      width: 100%;
      min-height: 50px;
      padding: 13px 14px;
      border: 1px solid #42546e;
      border-radius: 13px;
      background: #19273b;
      color: #fff;
      font: inherit;
      font-size: 16px;
      color-scheme: dark;
    }

    textarea { resize: vertical; }
    input::placeholder, textarea::placeholder { color: #94a6bd; }

    input:focus, textarea:focus {
      outline: 2px solid #85d1ff;
      outline-offset: 2px;
    }

    .choices {
      display: grid;
      gap: 11px;
    }

    button {
      min-height: 48px;
      border-radius: 13px;
      font: inherit;
      font-size: 14px;
      font-weight: 750;
      cursor: pointer;
      touch-action: manipulation;
    }

    .choices button {
      position: relative;
      width: 100%;
      padding: 16px 44px 16px 16px;
      border: 1px solid #3b4c65;
      text-align: left;
      background: #19273b;
      color: #f8fafc;
    }

    .choices button::after {
      content: '';
      position: absolute;
      top: 18px;
      right: 15px;
      width: 18px;
      height: 18px;
      border: 2px solid #70839e;
      border-radius: 50%;
    }

    .choices button.selected {
      border-color: #85d1ff;
      background: #1b3b56;
    }

    .choices button.selected::after {
      border: 5px solid #85d1ff;
      background: #123047;
    }

    .choices strong, .choices small { display: block; }

    .choices small {
      margin-top: 6px;
      color: #b9c9dc;
      font-size: 12px;
      font-weight: 400;
      line-height: 1.5;
    }

    .location-panel { margin-top: 18px; }

    .help {
      color: #b6c7dc;
      font-size: 12px;
      line-height: 1.6;
    }

    .location-map {
      height: 240px;
      margin-top: 14px;
      border: 1px solid #42546e;
      border-radius: 15px;
      background: #dce5eb;
      overflow: hidden;
    }

    footer {
      flex: 0 0 auto;
      display: grid;
      grid-template-columns: 1fr 1.5fr;
      gap: 10px;
      padding: 14px 20px;
      background: #162235;
      border-top: 1px solid #334257;
    }

    .primary {
      border: 0;
      background: #85d1ff;
      color: #102b40;
    }

    .secondary {
      border: 1px solid #42546e;
      background: #22334b;
      color: #fff;
    }

    .wide { width: 100%; }

    .icon-button {
      flex-shrink: 0;
      width: 44px;
      min-height: 44px;
      border: 1px solid #42546e;
      background: #22334b;
      color: #fff;
    }

    button:disabled { opacity: .45; cursor: default; }

    button:focus-visible {
      outline: 2px solid #85d1ff;
      outline-offset: 3px;
    }

    .error {
      padding: 12px;
      border: 1px solid #754451;
      border-radius: 12px;
      color: #ffd0d8;
      background: #432733;
      font-size: 13px;
      line-height: 1.6;
    }

    dl { margin: 0; }

    dl div {
      margin-bottom: 10px;
      padding: 13px 15px;
      border: 1px solid #334257;
      border-radius: 13px;
      background: #19273b;
    }

    dt { color: #a9bfd8; font-size: 11px; }

    dd {
      margin: 6px 0 0;
      font-size: 15px;
      font-weight: 600;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    @media (max-width: 380px) {
      :host { padding-left: 8px; padding-right: 8px; }
      header, main { padding: 16px; }
      footer { padding: 12px 16px; }
      h2 { font-size: 22px; }
      footer button { font-size: 12px; }
    }

    @media (prefers-reduced-motion: reduce) {
      .progress span { transition: none; }
    }
  `],
})
export class HomeRequestComponent implements OnDestroy {
  private readonly orders = inject(HomeOrderService);
  private readonly zone = inject(NgZone);
  private readonly locationService = inject(LocationService);

  @ViewChild('requestBody')
  private requestBody?: ElementRef<HTMLElement>;

  private scrollStepToTop(): void {
    if (this.requestBody) {
      this.requestBody.nativeElement.scrollTop = 0;
    }
  }

  @Output() closed = new EventEmitter<void>();
  @Output() created = new EventEmitter<HomeOrderResponse>();

  step = 1;

  readonly titles = [
    'Ton service',
    'Le lieu',
    'Le bon moment',
    'Ton budget',
    'Tout est bon ?',
  ];

  readonly services = ['Coupe', 'Barbe', 'Coupe et barbe'];

  service = '';
  address = '';
  note = '';

  timing: 'asap' | 'scheduled' = 'asap';
  date = '';
  time = '';
  price: number | null = 100;

  locationChoice: LocationChoice | null = null;
  locationSelected = false;
  position = { lat: DEFAULT_CENTER[0], lng: DEFAULT_CENTER[1] };

  locating = false;
  sending = false;
  error = '';

  private map?: L.Map;
  private marker?: L.Marker;
  private mapFrame?: number;
  private destroyed = false;

  // Ignore un ancien résultat GPS si le client change d'option.
  private locationRequestId = 0;

  get locationLabel(): string {
    if (this.locationChoice === 'gps') {
      return 'Ma position actuelle';
    }

    if (this.locationChoice === 'map') {
      return 'Emplacement choisi sur la carte';
    }

    return 'Adresse écrite';
  }

  @ViewChild('locationMap')
  set locationMap(host: ElementRef<HTMLDivElement> | undefined) {
    this.disposeMap();

    if (!host) return;

    this.mapFrame = requestAnimationFrame(() => {
      this.mapFrame = undefined;

      if (this.destroyed || this.locationChoice === 'gps') return;

      this.map = L.map(host.nativeElement).setView(
        [this.position.lat, this.position.lng],
        14
      );

      addMapTiles(L, this.map);

      this.map.on('click', (event: L.LeafletMouseEvent) => {
        this.zone.run(() => {
          this.setPosition(event.latlng.lat, event.latlng.lng);
        });
      });

      if (this.locationSelected) this.drawMarker();

      this.map.invalidateSize();
    });
  }

  selectLocation(choice: LocationChoice): void {
    if (this.locationChoice === choice) return;

    this.locationRequestId++;
    this.locating = false;
    this.locationChoice = choice;
    this.locationSelected = false;
    this.error = '';

    /*
     * Les données d'une ancienne option ne sont pas considérées
     * comme une validation du nouveau choix.
     */
    if (choice === 'gps') {
      this.useCurrentLocation();
    }
  }

  async useCurrentLocation(): Promise<void> {
    if (this.locating || this.locationChoice !== 'gps') return;

    const requestId = ++this.locationRequestId;

    this.error = '';
    this.locating = true;
    this.locationSelected = false;

    try {
      const position = await this.locationService.getCurrentPosition();

      if (
        this.destroyed ||
        requestId !== this.locationRequestId ||
        this.locationChoice !== 'gps'
      ) return;

      this.zone.run(() => {
        this.setPosition(position.latitude, position.longitude);
      });
    } catch (error: unknown) {
      if (
        this.destroyed ||
        requestId !== this.locationRequestId ||
        this.locationChoice !== 'gps'
      ) return;

      this.zone.run(() => {
        this.error = error instanceof Error
          ? error.message
          : 'Position inaccessible. Choisis la carte ou écris ton adresse.';
      });
    } finally {
      if (!this.destroyed && requestId === this.locationRequestId) {
        this.zone.run(() => {
          this.locating = false;
        });
      }
    }
  }
  private setPosition(lat: number, lng: number): void {
    this.position = {
      lat,
      lng: ((lng + 180) % 360 + 360) % 360 - 180,
    };

    this.locationSelected = true;
    this.error = '';

    if (this.locationChoice !== 'gps') {
      this.drawMarker();
    }
  }

  private drawMarker(): void {
    if (!this.map) return;

    const point: L.LatLngTuple = [
      this.position.lat,
      this.position.lng,
    ];

    if (this.marker) {
      this.marker.setLatLng(point);
      return;
    }

    this.marker = L.marker(point, {
      draggable: true,
      title: 'Lieu de la prestation',
      icon: L.divIcon({
        className: '',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        html:
          '<span style="display:block;width:32px;height:32px;'
          + 'border:4px solid white;border-radius:50%;background:#237cff;'
          + 'box-shadow:0 3px 12px #0006;box-sizing:border-box"></span>',
      }),
    }).addTo(this.map);

    this.marker.on('dragend', () => {
      const point = this.marker!.getLatLng();

      this.zone.run(() => {
        this.setPosition(point.lat, point.lng);
      });
    });
  }

  // Heure actuelle au Maroc, indépendante du fuseau de l'appareil.
  moroccoNow(): string {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Casablanca',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());

    const value = (type: string): string =>
      parts.find((part) => part.type === type)?.value || '';

    const hour = value('hour') === '24' ? '00' : value('hour');

    return `${value('year')}-${value('month')}-${value('day')}`
      + `T${hour}:${value('minute')}`;
  }

  validationError(step: number): string {
    if (step === 1) {
      return this.service.trim().length > 0
        && this.service.trim().length <= 200
        ? ''
        : 'Indique le service souhaité.';
    }

    if (step === 2) {
      if (!this.locationChoice) {
        return 'Choisis une seule méthode pour indiquer le lieu.';
      }

      if (this.note.length > 1000) {
        return 'Les indications doivent contenir 1 000 caractères maximum.';
      }

      if (this.locationChoice === 'address'
        && (!this.address.trim() || this.address.trim().length > 500)) {
        return 'Indique une adresse complète.';
      }

      return this.locationSelected
        && Number.isFinite(this.position.lat)
        && Number.isFinite(this.position.lng)
        && Math.abs(this.position.lat) <= 90
        && Math.abs(this.position.lng) <= 180
        ? ''
        : this.locationChoice === 'gps'
          ? 'Obtiens ta position pour continuer.'
          : 'Place un repère sur la carte pour continuer.';
    }

    if (step === 3 && this.timing === 'scheduled') {
      return this.date
        && this.time
        && `${this.date}T${this.time}` > this.moroccoNow()
        ? ''
        : 'Choisis une date et une heure futures au Maroc.';
    }

    if (step === 4) {
      const price = Number(this.price);
      const cents = price * 100;

      return this.price != null
        && Number.isFinite(price)
        && price > 0
        && price <= 99999999.99
        && Math.abs(cents - Math.round(cents)) < 0.00001
        ? ''
        : 'Indique un prix positif avec deux décimales maximum.';
    }

    return '';
  }

  back(): void {
    if (this.sending) return;

    this.error = '';

    // Invalide un éventuel résultat GPS encore en attente.
    this.locationRequestId++;
    this.locating = false;

    if (this.step === 1) {
      this.closed.emit();
    } else {
      this.step--;
      this.scrollStepToTop();
    }
  }

  next(): void {
    if (this.sending || this.locating) return;

    this.error = this.validationError(this.step);
    if (this.error) return;

    if (this.step < 5) {
      this.step++;
      this.scrollStepToTop();
      return;
    }

    // Vérifie à nouveau les étapes avant de contacter le backend.
    for (let step = 1; step <= 4; step++) {
      const error = this.validationError(step);

      if (error) {
        this.step = step;
        this.scrollStepToTop();
        this.error = error;
        return;
      }
    }

    const withAddress = this.locationChoice === 'address';

    this.sending = true;

    // La position est toujours envoyée : c'est elle qui permet de prévenir les professionnels proches.
    this.orders.create({
      serviceDescription: this.service.trim(),
      proposedPrice: Number(this.price),

      address: withAddress ? this.address.trim() : null,
      latitude: this.position.lat,
      longitude: this.position.lng,

      note: this.note.trim() || undefined,

      // Valeur locale au Maroc : ne pas utiliser toISOString().
      requestedStartLocal: this.timing === 'scheduled'
        ? `${this.date}T${this.time}:00`
        : null,
    })
      .pipe(
        finalize(() => {
          this.sending = false;
        })
      )
      .subscribe({
        next: (order) => {
          if (!this.destroyed) {
            this.created.emit(order);
          }
        },
        error: (error: unknown) => {
          if (this.destroyed) return;

          if (error instanceof HttpErrorResponse) {
            this.error = error.status === 0
              ? 'Connexion interrompue. Vérifie tes demandes avant de renvoyer.'
              : error.status === 401
                ? 'Reconnecte-toi pour envoyer ta demande.'
                : typeof error.error?.message === 'string'
                  ? error.error.message
                  : 'Impossible d’envoyer la demande.';
          } else {
            this.error = error instanceof Error
              ? error.message
              : 'Impossible d’envoyer la demande.';
          }
        },
      });
  }

  private disposeMap(): void {
    if (this.mapFrame !== undefined) {
      cancelAnimationFrame(this.mapFrame);
      this.mapFrame = undefined;
    }

    this.map?.remove();
    this.map = undefined;
    this.marker = undefined;
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.locationRequestId++;
    this.disposeMap();
  }
}