import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';

/** Session refusée par le serveur : une seule déconnexion, puis la connexion avec retour à la page. */
@Injectable({ providedIn: 'root' })
export class SessionExpiry {
  private readonly session = inject(SessionService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  check(refusedToken: string): void {
    setTimeout(() => {
      // Déjà traité par la page, ou nouvelle connexion entre-temps.
      if (this.session.token() !== refusedToken) return;
      this.auth.logout();
      void this.router.navigate(['/login'], { queryParams: { redirect: this.router.url, notice: 'expired' }, replaceUrl: true });
    });
  }
}
