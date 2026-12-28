import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { SessionService } from './session.service';
import { FavoriteProfessional } from '../models/barber.models';
import { BOOKING_ACCESS_DENIED, BookingAuthFailure, BookingSessionSnapshot } from './booking-auth-failure';
import { sameProfileSession } from './profile.service';

/*
 * Favoris du client (GET/POST/DELETE /clients/{id}/favorites), identité tirée de X-Team-Token côté serveur.
 * Chargement en arrière-plan (accueil, annuaire) : en 401/403, liste et cache vidés, sans redirection,
 *   sans déconnexion ni message intrusif.
 * Action explicite (cœur) : affichage anticipé annulé en cas d'échec ; 401 -> reconnexion (BookingAuthFailure) ;
 *   403 -> « Accès refusé. » ; 404 -> « Professionnel introuvable. ». Une seule requête en vol par professionnel,
 *   aucune nouvelle tentative. Un GET qui revient pendant une action garde l'affichage anticipé (retrait absent,
 *   ajout présent) ; un retrait ou un ajout réussi recharge la liste, ce qui écarte toute réponse GET plus ancienne.
 * Un GET réussi, même vide, fait foi. La liste appartient au compte et au jeton qui l'ont chargée :
 *   elle disparaît au changement de compte et les réponses tardives d'un autre compte sont ignorées.
 */
export const FAVORITE_NOT_FOUND = 'Professionnel introuvable.';
export const FAVORITE_ACTION_FAILED = 'Impossible de mettre à jour vos favoris.';
export const FAVORITE_SESSION_EXPIRED = 'Session absente ou expirée : reconnectez-vous pour gérer vos favoris.';

export type FavoriteLoadStatus = 'idle' | 'loading' | 'ready' | 'unauthorized' | 'forbidden' | 'error';

interface FavoriteState {
  readonly owner: BookingSessionSnapshot;
  readonly ids: number[];
  readonly list: FavoriteProfessional[];
  readonly status: FavoriteLoadStatus;
  /** Intention de chaque action explicite en vol, par professionnel (affichage anticipé). */
  readonly pendingOps: PendingOps;
  readonly actionError: string;
}

type PendingOps = Readonly<Record<number, 'add' | 'remove'>>;

function withoutOp(ops: PendingOps, id: number): PendingOps {
  const rest: Record<number, 'add' | 'remove'> = { ...ops };
  delete rest[id];
  return rest;
}

@Injectable({ providedIn: 'root' })
export class FavoriteService {
  private http = inject(HttpClient);
  private sessionService = inject(SessionService);
  private bookingAuth = inject(BookingAuthFailure);
  private readonly baseUrl = environment.apiBaseUrl;

  private readonly state = signal<FavoriteState | null>(null);
  private loadSeq = 0;

  /** État du compte courant seulement (même compte et même jeton) ; sinon rien n'est exposé. */
  private readonly owned = computed(() => {
    const s = this.state();
    return s && sameProfileSession(s.owner, this.bookingAuth.capture()) ? s : null;
  });

  readonly favoriteIds = computed(() => this.owned()?.ids ?? []);
  readonly favorites = computed(() => this.owned()?.list ?? []);
  readonly loadStatus = computed<FavoriteLoadStatus>(() => this.owned()?.status ?? 'idle');
  /** Message de la dernière action explicite (403, 404, autre), affiché dans une zone role="alert". */
  readonly actionError = computed(() => this.owned()?.actionError ?? '');

  isFavorite = computed(() => (barberId: number) => this.favoriteIds().includes(barberId));
  isPending = computed(() => (barberId: number) => {
    const ops = this.owned()?.pendingOps;
    return !!ops && ops[barberId] !== undefined;
  });

  private key(userId: number): string {
    return `fav_${userId}`;
  }

  private readCache(userId: number): number[] {
    try {
      const raw = localStorage.getItem(this.key(userId));
      const ids = raw ? JSON.parse(raw) : [];
      return Array.isArray(ids) ? ids.filter((id): id is number => Number.isSafeInteger(id)) : [];
    } catch { return []; }
  }

  private writeCache(userId: number, ids: number[]) {
    try { localStorage.setItem(this.key(userId), JSON.stringify(ids)); } catch {}
  }

  private clearCache(userId: number) {
    try { localStorage.removeItem(this.key(userId)); } catch {}
  }

  private isCurrent(used: BookingSessionSnapshot): boolean {
    return sameProfileSession(used, this.bookingAuth.capture());
  }

  /** État du compte `owner`, recréé vide si la liste en mémoire appartient à un autre compte. */
  private ensure(owner: BookingSessionSnapshot): FavoriteState {
    const s = this.state();
    if (s && sameProfileSession(s.owner, owner)) return s;
    const fresh: FavoriteState = { owner, ids: [], list: [], status: 'idle', pendingOps: {}, actionError: '' };
    this.state.set(fresh);
    return fresh;
  }

  private patch(owner: BookingSessionSnapshot, change: (s: FavoriteState) => Partial<FavoriteState>) {
    const s = this.state();
    if (!s || !sameProfileSession(s.owner, owner)) return;
    this.state.set({ ...s, ...change(s) });
  }

  /** Chargement en arrière-plan : aucune redirection, aucune déconnexion, aucune nouvelle tentative. */
  loadFavorites() {
    const used = this.bookingAuth.capture();
    const clientId = used.userId;
    if (!clientId || !this.sessionService.isClient()) {
      this.state.set(null);
      return;
    }
    const seq = ++this.loadSeq;
    this.ensure(used);
    // Cache : affichage immédiat des cœurs seulement, remplacé par la réponse du serveur.
    const cached = this.readCache(clientId);
    // Un retrait en vol n'est pas réaffiché depuis le cache.
    this.patch(used, s => ({
      status: 'loading',
      ids: s.ids.length ? s.ids : cached.filter(id => s.pendingOps[id] !== 'remove')
    }));

    this.http.get<FavoriteProfessional[]>(`${this.baseUrl}/clients/${clientId}/favorites`).subscribe({
      next: (favs) => {
        // Chargement dépassé ou autre compte : rien n'est modifié.
        if (seq !== this.loadSeq || !this.isCurrent(used)) return;
        const served = Array.isArray(favs) ? favs : [];
        // Réponse du serveur, même vide : elle remplace la liste et le cache, sauf pour les actions en vol
        // (réponse éventuellement antérieure à l'action) : un retrait reste absent, un ajout reste présent.
        this.patch(used, s => {
          const ops = s.pendingOps;
          const list = served.filter(f => ops[f.id] !== 'remove');
          for (const f of s.list) {
            if (ops[f.id] === 'add' && !list.some(x => x.id === f.id)) list.push(f);
          }
          const ids = list.map(f => f.id);
          for (const id of s.ids) {
            if (ops[id] === 'add' && !ids.includes(id)) ids.push(id);
          }
          return { list, ids, status: 'ready' };
        });
        this.writeCache(clientId, this.state()?.ids ?? []);
      },
      error: (error) => {
        if (seq !== this.loadSeq || !this.isCurrent(used)) return;
        const status = (error as { status?: number } | null)?.status;
        if (status === 401 || status === 403) this.clearCache(clientId);
        // Le cache n'est jamais présenté comme fiable après un échec.
        this.patch(used, () => ({
          list: [], ids: [],
          status: status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' : 'error'
        }));
      }
    });
  }

  /** Action explicite (cœur). Un second appui pendant la requête est ignoré. */
  toggleFavorite(barberId: number) {
    const used = this.bookingAuth.capture();
    const clientId = used.userId;
    if (!clientId || !this.sessionService.isClient()) return;
    if (!Number.isSafeInteger(barberId) || barberId <= 0) return;
    const current = this.ensure(used);
    if (current.pendingOps[barberId] !== undefined) return;

    const wasFavorite = current.ids.includes(barberId);
    const removed = current.list.find(f => f.id === barberId);
    // Affichage anticipé.
    this.patch(used, s => ({
      actionError: '',
      pendingOps: { ...s.pendingOps, [barberId]: wasFavorite ? 'remove' : 'add' },
      ids: wasFavorite ? s.ids.filter(id => id !== barberId) : [...s.ids, barberId],
      list: wasFavorite ? s.list.filter(f => f.id !== barberId) : s.list
    }));

    const url = `${this.baseUrl}/clients/${clientId}/favorites/${barberId}`;
    const request$ = wasFavorite ? this.http.delete(url) : this.http.post(url, {});
    request$.subscribe({
      next: () => {
        // Réponse tardive d'un autre compte : aucune écriture.
        if (!this.isCurrent(used)) return;
        this.patch(used, s => ({ pendingOps: withoutOp(s.pendingOps, barberId) }));
        this.writeCache(clientId, this.state()?.ids ?? []);
        // Rechargement en arrière-plan (détails publics d'un ajout ; après un retrait, toute réponse GET
        // plus ancienne est ainsi ignorée et ne peut plus réintroduire le favori).
        this.loadFavorites();
      },
      error: (error) => {
        // Erreur tardive d'un autre compte : aucun message, aucune déconnexion.
        if (!this.isCurrent(used)) return;
        // Annulation de l'affichage anticipé.
        this.patch(used, s => ({
          pendingOps: withoutOp(s.pendingOps, barberId),
          ids: wasFavorite
            ? (s.ids.includes(barberId) ? s.ids : [...s.ids, barberId])
            : s.ids.filter(id => id !== barberId),
          list: wasFavorite && removed && !s.list.some(f => f.id === barberId)
            ? [...s.list, removed].sort((a, b) => a.id - b.id)
            : s.list
        }));
        const status = (error as { status?: number } | null)?.status;
        if (status === 401) {
          // Reconnexion seulement pour cette action explicite.
          const outcome = this.bookingAuth.handle(error, used);
          if (outcome.kind === 'expired') this.patch(used, () => ({ actionError: FAVORITE_SESSION_EXPIRED }));
          return;
        }
        const message = status === 403 ? BOOKING_ACCESS_DENIED : status === 404 ? FAVORITE_NOT_FOUND : FAVORITE_ACTION_FAILED;
        this.patch(used, () => ({ actionError: message }));
      }
    });
  }
}
