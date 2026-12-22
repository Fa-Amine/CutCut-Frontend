import { Component, Input } from '@angular/core';
import { LoyaltyCard } from '../../core/services/loyalty.service';
import { TrPipe } from '../tr.pipe';

/** Carte à dix cases, comme une carte de fidélité en papier. */
@Component({
  selector: 'app-loyalty-card',
  standalone: true,
  imports: [TrPipe],
  template: `
    <article class="pass" [attr.aria-label]="'{n} visites sur 10' | tr:{ n: card.stamps }">
      <header><strong>{{ card.shopName }}</strong><span dir="ltr">{{ card.stamps }} / 10</span></header>
      <ol aria-hidden="true">
        @for (n of slots; track n) {
          <li [class.done]="n <= card.stamps" [class.reward]="n === 5 || n === 10" [class.next]="n === card.stamps + 1">
            @if (n <= card.stamps) { <i class="pi pi-check"></i> } @else if (n === 5 || n === 10) { <i class="pi pi-gift"></i> } @else { {{ n }} }
          </li>
        }
      </ol>
      <dl>
        <div><dt>{{ '5e visite' | tr }}</dt><dd>{{ card.freeService }}</dd></div>
        <div><dt>{{ '10e visite' | tr }}</dt><dd>{{ card.fullService }}</dd></div>
      </dl>
    </article>
  `,
  styles: [`
    :host { display: block; }
    .pass { display: grid; gap: 18px; padding: 20px; border-radius: 20px; background: #171717; color: #fff; }
    header { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
    header strong { font-size: 1.1rem; font-weight: 700; overflow-wrap: anywhere; min-width: 0; }
    header span { font-size: 0.95rem; font-weight: 700; white-space: nowrap; }
    ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
    li { aspect-ratio: 1; max-width: 54px; width: 100%; justify-self: center; display: flex; align-items: center; justify-content: center; border-radius: 50%; border: 1.5px solid #5c5c5c; color: #b5b5b5; font-size: 0.9rem; font-weight: 700; }
    li.reward { border-color: #f0c35b; color: #f0c35b; font-size: 1.1rem; }
    li.next { border-style: dashed; border-color: #fff; color: #fff; }
    li.reward.next { border-color: #f0c35b; color: #f0c35b; }
    li.done { background: #fff; border-color: #fff; color: #171717; }
    li.reward.done { background: #f0c35b; border-color: #f0c35b; }
    dl { margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding-top: 14px; border-top: 1px solid #3a3a3a; }
    dt { font-size: 0.78rem; color: #b5b5b5; }
    dd { margin: 2px 0 0; font-size: 0.92rem; font-weight: 700; overflow-wrap: anywhere; }
  `],
})
export class LoyaltyCardComponent {
  @Input({ required: true }) card!: LoyaltyCard;
  readonly slots = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
}
