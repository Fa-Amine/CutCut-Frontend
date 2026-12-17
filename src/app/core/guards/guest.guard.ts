import { TeamService } from '../services/team.service';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from '../services/session.service';
import { ProfessionalAccessService, professionalDestination } from '../services/professional-access.service';

export const guestGuard: CanActivateFn = async () => {
  const sessionService = inject(SessionService);
  const router = inject(Router);
  const team=inject(TeamService);

  // Professionnel : seule une classification vérifiée par le serveur oriente vers un espace.
  // Session absente, expirée ou erreur : la page de connexion reste affichée (pas de boucle).
  if (sessionService.isBarber()) {
    const destination = professionalDestination(await inject(ProfessionalAccessService).resolve());
    return destination ? router.parseUrl(destination) : true;
  }

  if(!team.session())return true;

  if (sessionService.isGuest()) {
    return true;
  }

  if (sessionService.isAdmin()) {
    return router.createUrlTree(['/admin/dashboard']);
  }

  return router.createUrlTree(['/']);
};
