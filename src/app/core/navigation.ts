import { safeProfessionalRedirect } from './services/professional-access.service';
import { UserRole } from './services/session.service';

const CLIENT_PATH = /^\/(?:(?:barbers|centres|chat)\/[1-9]\d*|f\/[A-Za-z0-9_-]{8,24}|fidelite|barbers|bookings|profile|home-service)$/;

/** Page de retour après connexion : routes internes connues seulement, selon le rôle. */
export function redirectAfterLogin(role: UserRole, requested: string | null): string {
  if (role === 'ADMIN') return '/admin/dashboard';
  if (role === 'BARBER') {
    const target = safeProfessionalRedirect(requested) ?? (requested && /^\/chat\/[1-9]\d*$/.test(requested) ? requested : null);
    if (target?.startsWith('/chat/')) return target;
    return '/espace-pro' + (target ? '?target=' + encodeURIComponent(target) : '');
  }
  return requested && CLIENT_PATH.test(requested) ? requested : '/';
}
