import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { LoyaltyGift, LoyaltyService, PublicProgram, sameService } from '../../core/services/loyalty.service';
import { SessionService } from '../../core/services/session.service';
import { TrPipe } from '../tr.pipe';

export interface BookableService { id: number; name: string; price: number; }
/** Cadeau choisi : la prestation offerte est ajoutée et déduite du total. */
export interface ChosenGift { giftId: number; serviceId: number; discount: number; }

/** Page de réservation : présente le programme, ou permet d'utiliser un cadeau déjà gagné. */
@Component({
  selector: 'app-loyalty-gift',
  standalone: true,
  imports: [TrPipe],
  styleUrl: './loyalty.css',
  styles: [`
    :host(.idle) { display: none; }
    .box { display: grid; gap: 10px; padding: 14px 16px; border: 1px solid #ecd9a6; border-radius: 14px; background: #fffaf0; }
    .box p { font-size: 0.9rem; line-height: 1.5; }
    label { display: flex; align-items: center; gap: 12px; min-height: 44px; font-weight: 700; cursor: pointer; }
    input { width: 22px; height: 22px; accent-color: #171717; flex-shrink: 0; }
  `],
  host: { '[class.idle]': '!program()?.active && !gifts().length' },
  template: `
    @if (gifts().length || program()?.active) {
      <div class="box">
        @for (gift of gifts(); track gift.id) {
          <label><input type="checkbox" [checked]="chosen === gift.id" [disabled]="disabled" (change)="toggle(gift)" />
            <span>{{ 'Utiliser mon cadeau : {gift}' | tr:{ gift: gift.label } }}</span></label>
        } @empty {
          <p><strong><i class="pi pi-gift" aria-hidden="true"></i> {{ 'Programme de fidélité' | tr }}</strong></p>
          <p>{{ 'Offert à la 5e visite : {free}. À la 10e : {full}.' | tr:{ free: program()!.freeService!, full: program()!.fullService! } }}</p>
        }
      </div>
    }
  `,
})
export class LoyaltyGiftComponent implements OnChanges {
  private readonly loyalty = inject(LoyaltyService);
  private readonly session = inject(SessionService);

  @Input({ required: true }) providerId = 0;
  @Input() services: BookableService[] = [];
  @Input() disabled = false;
  /** Change après chaque réservation : relit les cadeaux. */
  @Input() refresh = 0;
  /** Identifiant du cadeau choisi, tenu par la page (elle l'annule si la prestation est retirée). */
  @Input() chosen: number | null = null;
  @Output() readonly gift = new EventEmitter<ChosenGift | null>();

  readonly program = signal<PublicProgram | null>(null);
  readonly gifts = signal<LoyaltyGift[]>([]);
  private version = 0;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['providerId'] || changes['refresh'] || changes['services']) this.load();
  }

  private load(): void {
    const version = ++this.version;
    if (!this.providerId) return;
    this.loyalty.byProvider(this.providerId).subscribe({
      next: program => {
        if (version !== this.version) return;
        this.program.set(program);
        if (this.session.isClient()) this.loadGifts(program, version); else this.gifts.set([]);
      },
      // La fidélité ne doit jamais gêner une réservation.
      error: () => undefined,
    });
  }

  private loadGifts(program: PublicProgram, version: number): void {
    this.loyalty.cards().subscribe({
      next: cards => {
        if (version !== this.version) return;
        // Programme arrêté : le salon reste désigné par sa fiche, les cadeaux gagnés restent dus.
        const paths = program.bookPath ? [program.bookPath] : [`/barbers/${this.providerId}`, `/centres/${this.providerId}`];
        const card = cards.find(item => paths.includes(item.bookPath));
        this.gifts.set((card?.gifts ?? []).filter(gift => gift.state === 'AVAILABLE' && this.offered(gift)));
      },
      error: () => undefined,
    });
  }

  private offered(gift: LoyaltyGift): BookableService | undefined {
    return this.services.find(service => sameService(service.name, gift.label));
  }

  toggle(gift: LoyaltyGift): void {
    const service = this.offered(gift);
    this.gift.emit(this.chosen === gift.id || !service ? null : { giftId: gift.id, serviceId: service.id, discount: Number(service.price) });
  }
}
