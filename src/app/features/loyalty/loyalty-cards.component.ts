import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { LoyaltyCard, LoyaltyService, loyaltyFailure } from '../../core/services/loyalty.service';
import { LoyaltyCardComponent } from '../../shared/loyalty/loyalty-card.component';
import { TrPipe } from '../../shared/tr.pipe';

/** Cartes de fidélité du client. */
@Component({
  selector: 'app-loyalty-cards',
  standalone: true,
  imports: [FormsModule, RouterLink, ToggleSwitchModule, LoyaltyCardComponent, TrPipe],
  styleUrls: ['./loyalty-pages.css', '../../shared/loyalty/loyalty.css'],
  template: `
    <section class="page"><div class="shell">
      <div class="page-header"><span class="page-kicker">{{ 'Fidélité' | tr }}</span><h1>{{ 'Mes cartes' | tr }}</h1>
        <p>{{ 'Tes visites comptent toutes seules après chaque rendez-vous CutCut. Sans rendez-vous, scanne le QR code du salon.' | tr }}</p></div>
      <div class="stack">
        @if (loading()) { <p class="sub" role="status">{{ 'Chargement…' | tr }}</p> }
        @if (error()) { <p class="note bad" role="alert">{{ error() | tr }}</p> }
        @for (card of cards(); track card.id) {
          <article class="card">
            <app-loyalty-card [card]="card" />
            @if (card.today === 'PENDING') { <p class="note">{{ 'Visite d’aujourd’hui en attente : le salon doit la valider.' | tr }}</p> }
            @if (!card.active) { <p class="note">{{ 'Ce salon a arrêté son programme. Tes cadeaux gagnés restent valables.' | tr }}</p> }
            @for (gift of card.gifts; track gift.id) {
              <span class="gift"><i class="pi pi-gift" aria-hidden="true"></i> {{ (gift.state === 'RESERVED' ? 'Prévu à ton prochain rendez-vous : {gift}' : 'Cadeau disponible : {gift}') | tr:{ gift: gift.label } }}</span>
            }
            <a class="btn wide" [routerLink]="card.bookPath">{{ (available(card) ? 'Réserver avec mon cadeau' : 'Prendre rendez-vous') | tr }}</a>
            @if (card.googleWallet || (card.samsungWallet && android)) {
              <div class="actions">
                @if (card.googleWallet) { <button type="button" class="btn light" [disabled]="busy()" (click)="save(card, 'google')"><i class="pi pi-wallet" aria-hidden="true"></i> {{ 'Ajouter à Google Wallet' | tr }}</button> }
                @if (card.samsungWallet && android) { <button type="button" class="btn light" [disabled]="busy()" (click)="save(card, 'samsung')"><i class="pi pi-wallet" aria-hidden="true"></i> {{ 'Ajouter à Samsung Wallet' | tr }}</button> }
              </div>
            }
          </article>
        } @empty {
          @if (!loading() && !error()) {
            <div class="card"><h2>{{ 'Pas encore de carte' | tr }}</h2>
              <p class="sub">{{ 'Ta carte se crée à ta première visite chez un salon qui propose la fidélité.' | tr }}</p>
              <a class="btn wide" routerLink="/barbers">{{ 'Trouver un salon' | tr }}</a></div>
          }
        }
        @if (reminders() !== null) {
          <div class="card"><div class="row">
            <div class="grow"><h3>{{ 'Rappels de rendez-vous' | tr }}</h3>
              <p class="sub">{{ 'Toutes les deux semaines, un rappel pour ton salon préféré si tu n’as pas de rendez-vous.' | tr }}</p></div>
            <p-toggleswitch [ngModel]="reminders()" (ngModelChange)="setReminders($event)" [ariaLabel]="'Rappels de rendez-vous' | tr" />
          </div></div>
        }
      </div>
    </div></section>
  `,
})
export class LoyaltyCardsComponent {
  private readonly loyalty = inject(LoyaltyService);
  readonly cards = signal<LoyaltyCard[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly reminders = signal<boolean | null>(null);
  readonly android = /Android/i.test(navigator.userAgent);

  constructor() {
    this.loyalty.cards().subscribe({
      next: cards => { this.cards.set(cards); this.loading.set(false); },
      error: error => { this.error.set(loyaltyFailure(error)); this.loading.set(false); },
    });
    this.loyalty.reminders().subscribe({ next: value => this.reminders.set(value.enabled), error: () => undefined });
  }

  available(card: LoyaltyCard): boolean { return card.gifts.some(gift => gift.state === 'AVAILABLE'); }

  save(card: LoyaltyCard, wallet: 'google' | 'samsung'): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.loyalty.wallet(card.id, wallet).subscribe({
      next: ({ url }) => { this.busy.set(false); window.location.assign(url); },
      error: error => { this.busy.set(false); this.error.set(loyaltyFailure(error)); },
    });
  }

  setReminders(enabled: boolean): void {
    this.reminders.set(enabled);
    this.loyalty.setReminders(enabled).subscribe({ error: error => { this.reminders.set(!enabled); this.error.set(loyaltyFailure(error)); } });
  }
}
