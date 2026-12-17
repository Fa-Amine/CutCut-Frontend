import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from '../services/session.service';
import { ProfessionalAccessService } from '../services/professional-access.service';
import { professionalRedirect } from './professional-access.guard';

/*
 * /barber/** : réservé à l'indépendant vérifié par le serveur.
 * La navigation attend la classification : aucun rendu avant la décision.
 */
export const barberGuard: CanActivateFn = async (_route, state) => {
  const sessionService = inject(SessionService);
  const router = inject(Router);

  if (sessionService.isBarber()) {
    const result = await inject(ProfessionalAccessService).resolve();
    return result === 'INDEPENDENT' ? true : professionalRedirect(router, result, state.url);
  }

  if (sessionService.isAuthenticated()) {
    return router.createUrlTree(['/']);
  }

  return router.createUrlTree(['/login']);
};
