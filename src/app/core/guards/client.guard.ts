import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from '../services/session.service';

export const clientGuard: CanActivateFn = () => {
  const sessionService = inject(SessionService);
  const router = inject(Router);

  if (sessionService.isClient()) {
    return true;
  }

  if (sessionService.isAuthenticated()) {
    return router.createUrlTree(['/']);
  }

  return router.createUrlTree(['/login']);
};

/*
 * /profile : profil client uniquement.
 * Professionnel : renvoyé vers /barber/profile, dont la garde applique la classification
 * vérifiée par le serveur (directeur et employé redirigés vers leur tableau de bord).
 * Interface seulement : l'autorisation réelle reste vérifiée par le serveur.
 */
export const clientProfileGuard: CanActivateFn = () => {
  const sessionService = inject(SessionService);
  const router = inject(Router);

  if (sessionService.isClient()) return true;
  if (sessionService.isBarber()) return router.createUrlTree(['/barber/profile']);
  if (sessionService.isAuthenticated()) return router.createUrlTree(['/']);
  return router.createUrlTree(['/login'], { queryParams: { redirect: '/profile' } });
};
