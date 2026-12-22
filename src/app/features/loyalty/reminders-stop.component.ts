import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LoyaltyService, loyaltyFailure } from '../../core/services/loyalty.service';
import { TrPipe } from '../../shared/tr.pipe';

/** Lien des emails. Un clic est demandé : certaines messageries ouvrent les liens toutes seules. */
@Component({
  selector: 'app-reminders-stop',
  standalone: true,
  imports: [TrPipe],
  styleUrls: ['./loyalty-pages.css', '../../shared/loyalty/loyalty.css'],
  template: `
    <section class="page"><div class="shell">
      <div class="page-header"><span class="page-kicker">{{ 'Fidélité' | tr }}</span><h1>{{ 'Rappels de rendez-vous' | tr }}</h1></div>
      @if (done()) { <p class="note ok" role="status">{{ 'C’est noté : tu ne recevras plus ces rappels. Tu peux les réactiver dans Mes cartes.' | tr }}</p> }
      @else {
        <div class="card"><p class="sub">{{ 'Toutes les deux semaines, un rappel pour ton salon préféré si tu n’as pas de rendez-vous.' | tr }}</p>
          @if (error()) { <p class="note bad" role="alert">{{ error() | tr }}</p> }
          <button type="button" class="btn wide" [disabled]="busy()" (click)="stop()">{{ 'Ne plus recevoir ces rappels' | tr }}</button></div>
      }
    </div></section>
  `,
})
export class RemindersStopComponent {
  private readonly loyalty = inject(LoyaltyService);
  private readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token') ?? '';
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly error = signal('');

  stop(): void {
    this.busy.set(true);
    this.error.set('');
    this.loyalty.stopReminders(this.token).subscribe({
      next: () => { this.busy.set(false); this.done.set(true); },
      error: error => { this.busy.set(false); this.error.set(loyaltyFailure(error)); },
    });
  }
}
