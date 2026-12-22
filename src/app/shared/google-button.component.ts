import { AfterViewInit, Component, ElementRef, EventEmitter, NgZone, OnDestroy, Output, effect, inject, signal, viewChild } from '@angular/core';
import { AccountSecurityService } from '../core/services/account-security.service';
import { GoogleIdentityService } from '../core/services/google-identity.service';
import { LanguageService } from '../core/services/language.service';

/**
 * Bouton officiel « Continuer avec Google » (dessiné par Google, comme son règlement l'exige).
 * Absent tant que le serveur n'est pas configuré ou si un bloqueur empêche Google de se charger.
 */
@Component({
  selector: 'app-google-button',
  standalone: true,
  template: `<div #host class="host" [class.ready]="ready()"></div>`,
  styles: [`
    :host { display: block; }
    .host { display: flex; justify-content: center; min-height: 0; color-scheme: light; }
    .host.ready { min-height: 44px; }
  `],
})
export class GoogleButtonComponent implements AfterViewInit, OnDestroy {
  private readonly security = inject(AccountSecurityService);
  private readonly google = inject(GoogleIdentityService);
  private readonly lang = inject(LanguageService);
  private readonly zone = inject(NgZone);
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly viewReady = signal(false);
  private destroyed = false;

  @Output() readonly credential = new EventEmitter<string>();
  /** Permet à la page de n'afficher le séparateur « ou » qu'avec le bouton. */
  readonly ready = signal(false);

  constructor() {
    this.security.load();
    effect(() => {
      const clientId = this.security.config().googleClientId;
      const locale = this.lang.lang() === 'ar' ? 'ar' : 'fr';
      if (clientId && this.viewReady()) void this.render(clientId, locale);
    });
  }

  ngAfterViewInit(): void { this.viewReady.set(true); }
  ngOnDestroy(): void { this.destroyed = true; }

  private async render(clientId: string, locale: string): Promise<void> {
    try {
      const id = await this.google.load();
      if (this.destroyed) return;
      const host = this.host().nativeElement;
      id.initialize({ client_id: clientId, ux_mode: 'popup', callback: answer => this.zone.run(() => this.credential.emit(answer.credential)) });
      host.replaceChildren();
      id.renderButton(host, {
        type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', logo_alignment: 'center', locale,
        // Google accepte de 200 à 400 px.
        width: Math.max(200, Math.min(400, Math.floor(host.clientWidth || 320))),
      });
      this.ready.set(true);
    } catch {
      this.ready.set(false);
    }
  }
}
