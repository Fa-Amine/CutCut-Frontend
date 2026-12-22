import { Injectable, computed, signal } from '@angular/core';
import { AuthResponse } from '../models/auth.models';

export type UserRole = 'GUEST' | 'CLIENT' | 'BARBER' | 'ADMIN';
export type Account = Omit<AuthResponse, 'homeServiceToken' | 'passwordRemoved'>;

/*
 * Session unique du site : un jeton opaque délivré par le serveur, envoyé dans « Authorization: Bearer ».
 * Le profil stocké sert à l'affichage ; le serveur reste seul juge des droits.
 * Un profil sans jeton (ancienne version du site) n'est pas une session : il est effacé.
 */
export const USER_KEY = 'auth_user';
export const TOKEN_KEY = 'cutcut_session';
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

interface Session { token: string; account: Account; }

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly current = signal<Session | null>(restore());

  readonly user = computed<Account | null>(() => this.current()?.account ?? null);
  readonly token = computed<string | null>(() => this.current()?.token ?? null);
  readonly userId = computed(() => this.user()?.id ?? null);
  readonly role = computed<UserRole>(() => this.user()?.role ?? 'GUEST');

  readonly isGuest = computed(() => this.role() === 'GUEST');
  readonly isClient = computed(() => this.role() === 'CLIENT');
  readonly isBarber = computed(() => this.role() === 'BARBER');
  readonly isAdmin = computed(() => this.role() === 'ADMIN');
  readonly isAuthenticated = computed(() => this.current() !== null);

  constructor() {
    // Connexion, déconnexion ou changement de compte dans un autre onglet.
    window.addEventListener('storage', event => {
      if (event.key === null || event.key === TOKEN_KEY || event.key === USER_KEY) this.current.set(read());
    });
  }

  /** Ouvre la session. Faux si la réponse du serveur est incomplète : rien n'est alors enregistré. */
  open(response: AuthResponse): boolean {
    const { homeServiceToken: token, passwordRemoved: _, ...account } = response;
    if (!token || !valid(token, account)) return false;
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(account));
      localStorage.setItem(TOKEN_KEY, token);
    } catch { /* Stockage indisponible : la session vit jusqu'à la fermeture de l'onglet. */ }
    this.current.set({ token, account });
    return true;
  }

  clear(): void {
    this.current.set(null);
    forget();
  }
}

function valid(token: unknown, account: Partial<Account> | null): boolean {
  return typeof token === 'string' && TOKEN_FORMAT.test(token) && !!account &&
    Number.isSafeInteger(account.id) && ['CLIENT', 'BARBER', 'ADMIN'].includes(String(account.role));
}

function read(): Session | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const account = JSON.parse(localStorage.getItem(USER_KEY) || 'null') as Account | null;
    return valid(token, account) ? { token: token!, account: account! } : null;
  } catch {
    return null;
  }
}

function restore(): Session | null {
  try { sessionStorage.removeItem('cutcut_home_session'); } catch { /* Ancienne session « domicile ». */ }
  const session = read();
  if (!session) forget();
  return session;
}

function forget(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch { /* Stockage indisponible. */ }
}
