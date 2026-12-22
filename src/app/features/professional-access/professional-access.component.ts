import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ProfessionalAccessService, professionalDestination, safeProfessionalRedirect } from '../../core/services/professional-access.service';
import { AuthService } from '../../core/services/auth.service';
import { TrPipe } from '../../shared/tr.pipe';

/** Affichée uniquement quand la vérification de l'espace professionnel échoue (réseau ou serveur). */
@Component({
  selector: 'app-professional-access',
  standalone: true,
  imports: [TrPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <section role="alert">
        <img src="/assets/images/logo.png" alt="CutCut" />
        <h1>{{ 'Votre espace professionnel n’a pas pu être vérifié' | tr }}</h1>
        <p>{{ 'Le serveur est injoignable ou a rencontré une erreur. Votre compte n’a pas été modifié. Vérifiez votre connexion puis réessayez.' | tr }}</p>
        <p aria-live="polite">@if (retrying()) { {{ 'Vérification en cours…' | tr }} }</p>
        <button type="button" class="primary" (click)="retry()" [disabled]="retrying()">{{ 'Réessayer' | tr }}</button>
        <button type="button" (click)="relogin()" [disabled]="retrying()">{{ 'Se reconnecter' | tr }}</button>
      </section>
    </main>`,
  styles: [`
    main { min-height: 100vh; display: grid; place-items: center; padding: 24px; background: #f5f6f7; color: #171717; }
    section { max-width: 440px; background: #fff; border-radius: 20px; padding: 32px; display: grid; gap: 12px; }
    img { width: 72px; } h1 { font-size: 22px; line-height: 1.3; } p { line-height: 1.6; color: #525252; }
    button { min-height: 48px; border-radius: 999px; border: 1.5px solid #171717; background: #fff; color: #171717; font: inherit; font-weight: 700; cursor: pointer; }
    .primary { background: #171717; color: #fff; } button:disabled { opacity: .5; }
  `],
})
export class ProfessionalAccessComponent {
  private readonly access = inject(ProfessionalAccessService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly target = safeProfessionalRedirect(inject(ActivatedRoute).snapshot.queryParamMap.get('target'));
  readonly retrying = signal(false);

  async retry(): Promise<void> {
    if (this.retrying()) return;
    this.retrying.set(true);
    try {
      this.access.invalidate();
      const result = await this.access.resolve();
      const destination = professionalDestination(result);
      if (destination) await this.router.navigateByUrl(this.target ?? destination, { replaceUrl: true });
      else if (result !== 'ERROR') await this.relogin();
    } finally {
      this.retrying.set(false);
    }
  }

  async relogin(): Promise<void> {
    // La page de connexion est réservée aux visiteurs : fermer d'abord la session.
    this.auth.logout();
    await this.router.navigate(['/login'], { queryParams: this.target ? { redirect: this.target } : {}, replaceUrl: true });
  }
}
