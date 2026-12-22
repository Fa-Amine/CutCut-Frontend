import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { AuthService } from '../services/auth.service';
import {
  PROFESSIONAL_ENTRY,
  ProfessionalAccessResult,
  ProfessionalAccessService,
  professionalDestination,
  safeProfessionalRedirect,
  storedAccount,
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

/** Accueil des comptes non professionnels (comportement existant). */
function nonProfessionalHome(auth: AuthService): string {
  if (!auth.isLoggedIn()) return '/login';
  return storedAccount().role === 'ADMIN' ? '/admin/dashboard' : '/';
}

/** Pages /barber/** : réservées à l'indépendant vérifié. Les autres rôles gardent le comportement existant. */
export const independentGuard: CanActivateFn = async (_route, state) => {
  if (storedAccount().role !== 'BARBER') return true;
  const router = inject(Router);
  const result = await inject(ProfessionalAccessService).resolve();
  return result === 'INDEPENDENT' ? true : professionalRedirect(router, result, state.url);
};

/** /establishment/dashboard (data.professionalType = DIRECTOR) et /employee/dashboard (EMPLOYEE). */
export const professionalSpaceGuard: CanActivateFn = async (route, state) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const access = inject(ProfessionalAccessService);
  if (storedAccount().role !== 'BARBER') {
    if (auth.isLoggedIn()) return router.parseUrl(nonProfessionalHome(auth));
    const target = safeProfessionalRedirect(state.url);
    return router.createUrlTree(['/login'], { queryParams: target ? { redirect: target } : {} });
  }
  const result = await access.resolve();
  return result === route.data['professionalType'] ? true : professionalRedirect(router, result, state.url);
};

/** /espace-pro : oriente vers l'espace vérifié ; n'affiche la page que pour une erreur réseau ou serveur. */
export const professionalEntryGuard: CanActivateFn = async (route) => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const access = inject(ProfessionalAccessService);
  if (storedAccount().role !== 'BARBER') return router.parseUrl(nonProfessionalHome(auth));
  const result = await access.resolve();
  if (result === 'ERROR') return true;
  const target = safeProfessionalRedirect(route.queryParamMap.get('target'));
  const destination = professionalDestination(result);
  if (destination) return router.parseUrl(target ?? destination);
  return router.createUrlTree(['/login'], { queryParams: target ? { redirect: target } : {} });
};
