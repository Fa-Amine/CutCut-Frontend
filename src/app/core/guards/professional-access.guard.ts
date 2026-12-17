import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { SessionService } from '../services/session.service';
import {
  PROFESSIONAL_ENTRY,
  ProfessionalAccessResult,
  ProfessionalAccessService,
  professionalDestination,
  safeProfessionalRedirect,
} from '../services/professional-access.service';

/*
 * Redirection commune quand le type vérifié ne correspond pas à la page demandée.
 * Session absente ou expirée : connexion avec retour vers la page interne demandée.
 * Erreur réseau/serveur : page /espace-pro avec « Réessayer », jamais l'espace indépendant.
 */
export function professionalRedirect(router: Router, result: ProfessionalAccessResult, url: string): UrlTree {
  const destination = professionalDestination(result);
  if (destination) return router.parseUrl(destination);
  const target = safeProfessionalRedirect(url);
  if (result === 'ERROR') return router.createUrlTree([PROFESSIONAL_ENTRY], { queryParams: target ? { target } : {} });
  return router.createUrlTree(['/login'], { queryParams: target ? { redirect: target } : {} });
}

/** /establishment/dashboard (data.professionalType = DIRECTOR) et /employee/dashboard (EMPLOYEE). */
export const professionalSpaceGuard: CanActivateFn = async (route, state) => {
  const session = inject(SessionService);
  const access = inject(ProfessionalAccessService);
  const router = inject(Router);
  if (!session.isBarber()) {
    if (session.isAuthenticated()) return router.createUrlTree(['/']);
    const target = safeProfessionalRedirect(state.url);
    return router.createUrlTree(['/login'], { queryParams: target ? { redirect: target } : {} });
  }
  const result = await access.resolve();
  return result === route.data['professionalType'] ? true : professionalRedirect(router, result, state.url);
};

/** /espace-pro : oriente vers l'espace vérifié ; n'affiche la page que pour une erreur réseau ou serveur. */
export const professionalEntryGuard: CanActivateFn = async (route) => {
  const session = inject(SessionService);
  const access = inject(ProfessionalAccessService);
  const router = inject(Router);
  if (!session.isBarber()) return router.createUrlTree([session.isAuthenticated() ? '/' : '/login']);
  const result = await access.resolve();
  if (result === 'ERROR') return true;
  const target = safeProfessionalRedirect(route.queryParamMap.get('target'));
  if (professionalDestination(result)) return router.parseUrl(target ?? professionalDestination(result)!);
  return router.createUrlTree(['/login'], { queryParams: target ? { redirect: target } : {} });
};
