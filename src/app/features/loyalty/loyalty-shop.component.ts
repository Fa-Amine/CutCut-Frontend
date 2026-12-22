import { Component } from '@angular/core';
import { LoyaltyManagerComponent } from '../../shared/loyalty/loyalty-manager.component';
import { TrPipe } from '../../shared/tr.pipe';

@Component({
  selector: 'app-loyalty-shop',
  standalone: true,
  imports: [LoyaltyManagerComponent, TrPipe],
  styleUrl: './loyalty-pages.css',
  template: `
    <section class="page"><div class="shell wide">
      <div class="page-header"><span class="page-kicker">{{ 'Fidélité' | tr }}</span><h1>{{ 'Fais revenir tes clients' | tr }}</h1>
        <p>{{ 'La 5e visite offre une prestation de ton choix, la 10e une coupe complète.' | tr }}</p></div>
      <app-loyalty-manager />
    </div></section>
  `,
})
export class LoyaltyShopComponent {}
