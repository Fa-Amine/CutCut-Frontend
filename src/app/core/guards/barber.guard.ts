import { catchError, map, of } from 'rxjs';
import { TeamService } from '../services/team.service';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from '../services/session.service';

export const barberGuard: CanActivateFn = (_route,state) => {
  const sessionService = inject(SessionService);
  const router = inject(Router);
  const team=inject(TeamService);
  if(team.session()?.hasTeam&&state.url.startsWith('/barber/'))return team.me().pipe(map(()=>router.parseUrl(team.professionalHome())),catchError(()=>of(router.parseUrl('/team'))));

  if (sessionService.isBarber()) {
    return true;
  }

  if (sessionService.isAuthenticated()) {
    return router.createUrlTree(['/']);
  }

  return router.createUrlTree(['/login']);
};