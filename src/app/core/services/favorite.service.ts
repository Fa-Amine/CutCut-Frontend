import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { SessionService } from './session.service';
import { BarberListItem } from '../models/barber.models';

/** Favoris du client : le serveur fait foi, l'affichage est mis à jour avant sa réponse. */
@Injectable({ providedIn: 'root' })
export class FavoriteService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly baseUrl = environment.apiBaseUrl;

  readonly favorites = signal<BarberListItem[]>([]);
  readonly favoriteIds = signal<number[]>([]);
  readonly isFavorite = computed(() => (barberId: number) => this.favoriteIds().includes(barberId));

  loadFavorites(): void {
    const clientId = this.session.userId();
    if (!clientId || !this.session.isClient()) {
      this.set([], []);
      return;
    }
    this.http.get<BarberListItem[]>(`${this.baseUrl}/clients/${clientId}/favorites`).subscribe({
      next: list => {
        if (this.session.userId() === clientId) this.set((list ?? []).map(item => item.id), list ?? []);
      },
      error: () => undefined,
    });
  }

  toggleFavorite(barberId: number): void {
    const clientId = this.session.userId();
    if (!clientId || !this.session.isClient()) return;
    const ids = this.favoriteIds();
    const list = this.favorites();
    const removing = ids.includes(barberId);
    this.set(
      removing ? ids.filter(id => id !== barberId) : [...ids, barberId],
      removing ? list.filter(item => item.id !== barberId) : list,
    );
    const url = `${this.baseUrl}/clients/${clientId}/favorites/${barberId}`;
    (removing ? this.http.delete(url) : this.http.post(url, {})).subscribe({
      next: () => { if (!removing) this.loadFavorites(); },
      // Le serveur n'a rien enregistré : l'écran revient à l'état réel.
      error: () => this.set(ids, list),
    });
  }

  private set(ids: number[], list: BarberListItem[]): void {
    this.favoriteIds.set(ids);
    this.favorites.set(list);
  }
}
