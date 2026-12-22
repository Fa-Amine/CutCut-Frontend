import { Injectable } from '@angular/core';

/** Partie utilisée de la bibliothèque officielle Google Identity Services. */
interface GoogleId {
  initialize(options: { client_id: string; callback: (answer: { credential: string }) => void; ux_mode: 'popup'; cancel_on_tap_outside?: boolean }): void;
  renderButton(host: HTMLElement, options: Record<string, string | number>): void;
}
declare global { interface Window { google?: { accounts?: { id?: GoogleId } } } }

/** Inscription commencée avec Google : gardée en mémoire seulement, le temps de saisir le téléphone. */
export interface PendingGoogleSignup { credential: string; name: string; email: string; }

const SCRIPT = 'https://accounts.google.com/gsi/client';

@Injectable({ providedIn: 'root' })
export class GoogleIdentityService {
  private loading?: Promise<GoogleId>;
  pending: PendingGoogleSignup | null = null;

  /** Chargé uniquement sur les pages qui affichent le bouton : aucun appel à Google ailleurs. */
  load(): Promise<GoogleId> {
    return this.loading ??= new Promise<GoogleId>((resolve, reject) => {
      const ready = () => window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error('Google indisponible'));
      if (window.google?.accounts?.id) { ready(); return; }
      const script = document.createElement('script');
      script.src = SCRIPT;
      script.async = true;
      script.onload = ready;
      script.onerror = () => { script.remove(); reject(new Error('Google indisponible')); };
      document.head.append(script);
    }).catch(error => { this.loading = undefined; throw error; });
  }
}
