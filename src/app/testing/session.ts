import { TOKEN_KEY, USER_KEY } from '../core/services/session.service';
import { UserRole } from '../core/models/auth.models';

export const TOKEN = 'A'.repeat(43);

/** À appeler avant la création de SessionService, qui lit le stockage à son démarrage. */
export function storeSession(role: UserRole, id = 7): void {
  localStorage.setItem(USER_KEY, JSON.stringify({ id, role, name: 'Test', email: 't@t.ma', phone: '06' }));
  localStorage.setItem(TOKEN_KEY, TOKEN);
}
