import { Component, OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LoyaltyCard, LoyaltyService, PublicProgram, loyaltyFailure } from '../../core/services/loyalty.service';
import { SessionService } from '../../core/services/session.service';
import { LoyaltyCardComponent } from '../../shared/loyalty/loyalty-card.component';
import { TrPipe } from '../../shared/tr.pipe';

/** Page ouverte par le QR code du salon : cutcut.online/f/{code}. */
@Component({
  selector: 'app-loyalty-scan',
  standalone: true,
  imports: [RouterLink, LoyaltyCardComponent, TrPipe],
  styleUrls: ['./loyalty-pages.css', '../../shared/loyalty/loyalty.css'],
  template: `
    <section class="page"><div class="shell">
      <div class="page-header"><span class="page-kicker">{{ 'Fidélité' | tr }}</span><h1>{{ program()?.shopName || ('Programme de fidélité' | tr) }}</h1></div>
      <div class="stack">
        @if (loading()) { <p class="sub" role="status">{{ 'Chargement…' | tr }}</p> }
        @if (error()) { <p class="note bad" role="alert">{{ error() | tr }}</p> }
        @if (card(); as c) {
          <app-loyalty-card [card]="c" />
          @if (c.today === 'CONFIRMED') { <p class="note ok" role="status">{{ 'Visite validée. À bientôt !' | tr }}</p> }
          @else { <p class="note" role="status">{{ 'Montre cet écran au salon : il valide ta visite sur son téléphone.' | tr }}</p> }
          @for (gift of c.gifts; track gift.id) { <span class="gift"><i class="pi pi-gift" aria-hidden="true"></i> {{ 'Cadeau disponible : {gift}' | tr:{ gift: gift.label } }}</span> }
          <a class="btn light wide" routerLink="/fidelite">{{ 'Voir mes cartes' | tr }}</a>
        } @else {
          @if (program(); as p) { @if (p.active) {
            <div class="card">
              <p>{{ 'Offert à la 5e visite : {free}. À la 10e : {full}.' | tr:{ free: p.freeService!, full: p.fullService! } }}</p>
              @if (session.isClient()) {
                <button type="button" class="btn wide" [disabled]="busy()" (click)="scan()">{{ 'Faire compter ma visite' | tr }}</button>
              } @else if (session.isGuest()) {
                <a class="btn wide" routerLink="/login" [queryParams]="{ redirect: path }">{{ 'Se connecter' | tr }}</a>
                <a class="btn light wide" routerLink="/register" [queryParams]="{ redirect: path }">{{ 'Créer un compte' | tr }}</a>
              } @else { <p class="note">{{ 'Connecte-toi avec un compte client pour utiliser la fidélité.' | tr }}</p> }
            </div>
          } @else { <p class="note">{{ 'Le programme de fidélité de ce salon n’est pas actif.' | tr }}</p> } }
        }
      </div>
    </div></section>
  `,
})
export class LoyaltyScanComponent implements OnDestroy {
  private readonly loyalty = inject(LoyaltyService);
  readonly session = inject(SessionService);
  private readonly code = inject(ActivatedRoute).snapshot.paramMap.get('code') ?? '';
  readonly path = '/f/' + this.code;
  readonly program = signal<PublicProgram | null>(null);
  readonly card = signal<LoyaltyCard | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    this.loyalty.byCode(this.code).subscribe({
      next: program => { this.program.set(program); this.loading.set(false); },
      error: error => { this.error.set(loyaltyFailure(error)); this.loading.set(false); },
    });
  }
  ngOnDestroy(): void { clearInterval(this.timer); }

  scan(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.loyalty.scan(this.code).subscribe({
      next: card => { this.busy.set(false); this.card.set(card); if (card.today === 'PENDING') this.follow(card.id); },
      error: error => { this.busy.set(false); this.error.set(loyaltyFailure(error)); },
    });
  }

  /** Affiche la validation dès que le salon l'a faite, pendant dix minutes au plus. */
  private follow(id: number): void {
    const until = Date.now() + 600_000;
    this.timer = setInterval(() => {
      if (Date.now() > until) { clearInterval(this.timer); return; }
      if (document.visibilityState !== 'visible') return;
      this.loyalty.cards().subscribe({
        next: cards => {
          const card = cards.find(item => item.id === id);
          if (!card || card.today === 'PENDING') return;
          clearInterval(this.timer);
          if (card.today === 'REJECTED') { this.card.set(null); this.error.set('Le salon n’a pas validé ta visite aujourd’hui. Demande-lui sur place.'); }
          else this.card.set(card);
        },
        error: () => undefined,
      });
    }, 5000);
  }
}
