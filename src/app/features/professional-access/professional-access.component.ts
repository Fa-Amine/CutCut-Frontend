import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import {
  ProfessionalAccessService,
  professionalDestination,
  safeProfessionalRedirect,
} from '../../core/services/professional-access.service';

/*
 * Affichée uniquement quand la vérification de l'espace professionnel échoue
 * pour une raison réseau ou serveur. N'ouvre jamais l'espace indépendant par défaut.
 */
@Component({
  selector: 'app-professional-access',
  standalone: true,
  imports: [RouterLink, ButtonModule],
  templateUrl: './professional-access.component.html',
  styleUrl: './professional-access.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfessionalAccessComponent {
  private readonly access = inject(ProfessionalAccessService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly retrying = signal(false);
  readonly target = safeProfessionalRedirect(this.route.snapshot.queryParamMap.get('target'));
  readonly loginParams = this.target ? { redirect: this.target } : {};

  async retry(): Promise<void> {
    if (this.retrying()) return;
    this.retrying.set(true);
    try {
      this.access.invalidate();
      const result = await this.access.resolve();
      const destination = professionalDestination(result);
      if (destination) {
        await this.router.navigateByUrl(this.target ?? destination, { replaceUrl: true });
      } else if (result !== 'ERROR') {
        await this.router.navigate(['/login'], { queryParams: this.loginParams, replaceUrl: true });
      }
    } finally {
      this.retrying.set(false);
    }
  }
}
