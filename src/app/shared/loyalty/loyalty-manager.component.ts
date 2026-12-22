import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { forkJoin } from 'rxjs';
import { LanguageService } from '../../core/services/language.service';
import { LoyaltyProgram, LoyaltyService, PendingVisit, ShopCard, loyaltyFailure } from '../../core/services/loyalty.service';
import { TrPipe } from '../tr.pipe';
import { qrImage, qrPoster } from './shop-qr';

/** Espace fidélité d'un barbier ou d'un centre : réglage, QR code, visites à valider et clients. */
@Component({
  selector: 'app-loyalty-manager',
  standalone: true,
  imports: [DatePipe, FormsModule, ToggleSwitchModule, TrPipe],
  styleUrl: './loyalty.css',
  styles: [`
    .columns { display: grid; gap: 16px; align-items: start; }
    @media (min-width: 900px) { .columns { grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); } }
    .qr { width: min(260px, 100%); aspect-ratio: 1; justify-self: center; border: 1px solid #e5e5e5; border-radius: 16px; }
    .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
    .stats div { padding: 12px; border-radius: 14px; background: #f6f6f6; }
    .stats strong { display: block; font-size: 1.4rem; }
    .stats span { font-size: 0.8rem; color: #64707d; line-height: 1.35; display: block; }
    :host > .note { margin-bottom: 16px; }
  `],
  template: `
    @if (loading()) { <p class="sub" role="status">{{ 'Chargement…' | tr }}</p> }
    @if (error()) { <p class="note bad" role="alert">{{ error() | tr }}</p> }
    @if (done()) { <p class="note ok" role="status">{{ done() | tr }}</p> }
    @if (program(); as p) {
      <div class="stack">
        @if (visits().length) {
          <section class="card" aria-labelledby="visits-title">
            <h2 id="visits-title">{{ 'Visites à valider' | tr }}</h2>
            <p class="sub">{{ 'Ces clients ont scanné ton QR code. Valide seulement ceux que tu as reçus.' | tr }}</p>
            <div class="list">
              @for (visit of visits(); track visit.id) {
                <div class="row">
                  <div class="grow"><p class="name">{{ visit.clientName }}</p>
                    <p class="sub">{{ 'Visite n° {n}' | tr:{ n: visit.visitNumber } }} · {{ visit.day | date:'dd/MM' }}</p>
                    @for (gift of visit.gifts; track gift.id) { <span class="gift"><i class="pi pi-gift" aria-hidden="true"></i> {{ gift.label }}</span> }
                  </div>
                  <div class="actions">
                    <button type="button" class="btn light" [disabled]="busy()" (click)="decide(visit, false)">{{ 'Refuser' | tr }}</button>
                    <button type="button" class="btn" [disabled]="busy()" (click)="decide(visit, true)">{{ 'Valider' | tr }}</button>
                  </div>
                </div>
              }
            </div>
          </section>
        }

        <div class="columns">
          <div class="stack">
            <section class="card" aria-labelledby="program-title">
              <div class="row">
                <h2 id="program-title">{{ 'Programme de fidélité' | tr }}</h2>
                @if (p.canEdit) { <p-toggleswitch [ngModel]="active()" (ngModelChange)="setActive($event)" [disabled]="busy() || !canActivate()" [ariaLabel]="'Activer le programme' | tr" /> }
              </div>
              <p class="sub">{{ (p.active ? 'Actif : chaque visite terminée ou validée compte.' : 'Inactif : tes clients ne le voient pas. Choisis les deux cadeaux, puis active-le.') | tr }}</p>
              @if (p.services.length < 2) {
                <p class="note">{{ 'Ajoute au moins deux prestations dans ta liste de services pour pouvoir choisir les cadeaux.' | tr }}</p>
              } @else if (p.canEdit) {
                <div class="field">
                  <label for="free">{{ '5e visite : prestation offerte' | tr }}</label>
                  <select id="free" [(ngModel)]="free" [disabled]="busy()">
                    <option [ngValue]="null" disabled>{{ 'Choisir une prestation' | tr }}</option>
                    @for (name of p.services; track name) { <option [ngValue]="name" [disabled]="name === full">{{ name }}</option> }
                  </select>
                </div>
                <div class="field">
                  <label for="full">{{ '10e visite : coupe complète offerte' | tr }}</label>
                  <select id="full" [(ngModel)]="full" [disabled]="busy()">
                    <option [ngValue]="null" disabled>{{ 'Choisir une prestation' | tr }}</option>
                    @for (name of p.services; track name) { <option [ngValue]="name" [disabled]="name === free">{{ name }}</option> }
                  </select>
                </div>
                @if (p.active && changed()) {
                  <button type="button" class="btn wide" [disabled]="busy()" (click)="save(true)">{{ 'Enregistrer les cadeaux' | tr }}</button>
                  <p class="sub">{{ 'Les cadeaux déjà gagnés ne changent pas.' | tr }}</p>
                }
              } @else if (p.freeService) {
                <p>{{ 'Offert à la 5e visite : {free}. À la 10e : {full}.' | tr:{ free: p.freeService, full: p.fullService! } }}</p>
              }
            </section>

            @if (p.cards || p.active) {
              <section class="card" aria-labelledby="clients-title">
                <h2 id="clients-title">{{ 'Clients fidèles' | tr }}</h2>
                <div class="stats">
                  <div><strong>{{ p.cards }}</strong><span>{{ 'clients avec une carte' | tr }}</span></div>
                  <div><strong>{{ p.visitsThisMonth }}</strong><span>{{ 'visites ce mois-ci' | tr }}</span></div>
                  <div><strong>{{ p.giftsUsed }}</strong><span>{{ 'cadeaux offerts' | tr }}</span></div>
                </div>
                <div class="list">
                  @for (card of cards(); track card.id) {
                    <div class="row">
                      <div class="grow"><p class="name">{{ card.clientName }}</p>
                        <p class="sub"><bdi dir="ltr">{{ card.stamps }} / 10</bdi> · {{ card.lastVisit | date:'dd/MM/yyyy' }}</p>
                      </div>
                      @for (gift of card.gifts; track gift.id) {
                        <button type="button" class="btn light" [disabled]="busy()" (click)="use(card, gift.id)">
                          <i class="pi pi-gift" aria-hidden="true"></i> {{ (asking() === gift.id ? 'Confirmer le cadeau : {gift}' : 'Offrir : {gift}') | tr:{ gift: gift.label } }}</button>
                      }
                    </div>
                  } @empty { <p class="sub">{{ 'Tes premiers clients fidèles apparaîtront ici.' | tr }}</p> }
                </div>
              </section>
            }
          </div>

          @if (p.active && p.url) {
            <section class="card" aria-labelledby="qr-title">
              <h2 id="qr-title">{{ 'Ton QR code' | tr }}</h2>
              <p class="sub">{{ 'Pose-le au comptoir. Le client le scanne avec son téléphone, tu valides sa visite. Les rendez-vous CutCut terminés comptent tout seuls.' | tr }}</p>
              @if (qr()) { <img class="qr" [src]="qr()" [alt]="'QR code de {name}' | tr:{ name: p.shopName }" /> }
              <button type="button" class="btn wide" (click)="download(p)">{{ 'Télécharger l’affiche' | tr }}</button>
            </section>
          }
        </div>
      </div>
    }
  `,
})
export class LoyaltyManagerComponent implements OnDestroy {
  private readonly loyalty = inject(LoyaltyService);
  private readonly lang = inject(LanguageService);

  readonly program = signal<LoyaltyProgram | null>(null);
  readonly visits = signal<PendingVisit[]>([]);
  readonly cards = signal<ShopCard[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly done = signal('');
  readonly qr = signal('');
  readonly active = signal(false);
  /** Cadeau en attente d'un second appui : il ne peut pas être rendu. */
  readonly asking = signal<number | null>(null);
  readonly #free = signal<string | null>(null);
  readonly #full = signal<string | null>(null);
  readonly canActivate = computed(() => this.active() || (!!this.#free() && !!this.#full() && this.#free() !== this.#full()));
  readonly changed = computed(() => this.canActivate() && (this.#free() !== this.program()?.freeService || this.#full() !== this.program()?.fullService));

  // Les nouveaux scans apparaissent sans recharger la page.
  private readonly timer = setInterval(() => { if (document.visibilityState === 'visible' && this.active() && !this.busy()) this.loadVisits(); }, 15000);

  constructor() { this.load(); }
  ngOnDestroy(): void { clearInterval(this.timer); }

  get free(): string | null { return this.#free(); }
  set free(value: string | null) { this.#free.set(value); }
  get full(): string | null { return this.#full(); }
  set full(value: string | null) { this.#full.set(value); }

  private load(): void {
    this.loyalty.program().subscribe({
      next: program => { this.loading.set(false); this.show(program); this.loadActivity(); },
      error: error => { this.loading.set(false); this.error.set(loyaltyFailure(error)); },
    });
  }

  private show(program: LoyaltyProgram): void {
    this.program.set(program);
    this.active.set(program.active);
    // Une prestation retirée de la liste doit être choisie à nouveau.
    this.free = program.services.includes(program.freeService ?? '') ? program.freeService : null;
    this.full = program.services.includes(program.fullService ?? '') ? program.fullService : null;
    if (program.active && program.url) void qrImage(program.url).then(image => this.qr.set(image));
  }

  private loadActivity(): void {
    forkJoin([this.loyalty.pendingVisits(), this.loyalty.shopCards()]).subscribe({
      next: ([visits, cards]) => { this.visits.set(visits); this.cards.set(cards); },
      // 403 : employé sans droit sur les rendez-vous, il voit seulement le programme.
      error: error => { if (error?.status !== 403) this.error.set(loyaltyFailure(error)); },
    });
  }

  private loadVisits(): void {
    this.loyalty.pendingVisits().subscribe({ next: visits => this.visits.set(visits), error: () => undefined });
  }

  setActive(on: boolean): void { this.active.set(on); this.save(on); }

  save(active: boolean): void {
    if (this.busy()) return;
    this.begin();
    this.loyalty.save({ active, freeService: this.free, fullService: this.full }).subscribe({
      next: program => {
        this.busy.set(false);
        this.show(program);
        this.done.set(active ? 'Programme actif. Affiche ton QR code au salon.' : 'Programme désactivé. Les cadeaux déjà gagnés restent valables.');
        this.loadActivity();
      },
      error: error => { this.active.set(!!this.program()?.active); this.fail(error); },
    });
  }

  decide(visit: PendingVisit, approve: boolean): void {
    if (this.busy()) return;
    this.begin();
    this.loyalty.decide(visit.id, approve).subscribe({ next: () => this.reload(approve ? 'Visite validée.' : 'Visite refusée.'), error: error => { this.fail(error); this.loadVisits(); } });
  }

  use(_card: ShopCard, gift: number): void {
    if (this.busy()) return;
    if (this.asking() !== gift) { this.asking.set(gift); return; }
    this.begin();
    this.loyalty.useGift(gift).subscribe({ next: () => this.reload('Cadeau offert.'), error: error => this.fail(error) });
  }

  async download(program: LoyaltyProgram): Promise<void> {
    const image = await qrPoster(program, {
      title: this.lang.tr('Programme de fidélité'),
      subtitle: this.lang.tr('Scanne pour faire compter ta visite'),
      fifth: this.lang.tr('Offert à la 5e visite : {free}', { free: program.freeService! }),
      tenth: this.lang.tr('Offert à la 10e visite : {full}', { full: program.fullService! }),
    }, this.lang.lang() === 'ar');
    const link = document.createElement('a');
    link.href = image;
    link.download = 'cutcut-fidelite.png';
    link.click();
  }

  private begin(): void { this.busy.set(true); this.error.set(''); this.done.set(''); }
  private fail(error: unknown): void { this.busy.set(false); this.asking.set(null); this.error.set(loyaltyFailure(error)); }
  private reload(message: string): void {
    this.busy.set(false);
    this.asking.set(null);
    this.done.set(message);
    this.loyalty.program().subscribe({ next: program => this.show(program), error: () => undefined });
    this.loadActivity();
  }
}
