import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

export type GiftState = 'AVAILABLE' | 'RESERVED' | 'USED';
export interface LoyaltyGift { id: number; visit: number; label: string; state: GiftState; }

export interface LoyaltyCard {
  id: number; shopName: string; bookPath: string; active: boolean;
  /** visits : total ; stamps : avancement du cycle de 10. */
  visits: number; stamps: number; freeService: string; fullService: string;
  today: 'PENDING' | 'CONFIRMED' | 'REJECTED' | null;
  gifts: LoyaltyGift[]; googleWallet: boolean; samsungWallet: boolean;
}

export interface PublicProgram { active: boolean; shopName: string | null; bookPath: string | null; freeService: string | null; fullService: string | null; }

export interface LoyaltyProgram {
  canEdit: boolean; active: boolean; url: string | null; freeService: string | null; fullService: string | null;
  services: string[]; shopName: string; cards: number; visitsThisMonth: number; giftsUsed: number;
}

export interface PendingVisit { id: number; clientName: string; day: string; visitNumber: number; gifts: LoyaltyGift[]; }
export interface ShopCard { id: number; clientName: string; visits: number; stamps: number; lastVisit: string | null; gifts: LoyaltyGift[]; }

/** Code contenu dans le QR du salon : une adresse CutCut, jamais une autre. */
export function shopCode(scanned: string): string | null {
  return /^https:\/\/(?:www\.)?cutcut\.online\/f\/([A-Za-z0-9_-]{8,24})\/?$/.exec(scanned.trim())?.[1] ?? null;
}

export function sameService(a: string, b: string): boolean { return a.trim().toLowerCase() === b.trim().toLowerCase(); }

/** Message du serveur s'il explique quoi faire, sinon un message général (à passer dans tr). */
export function loyaltyFailure(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return 'Le serveur ne répond pas. Réessaie dans un instant.';
  if (error.status === 0) return 'Connexion au serveur impossible. Vérifie ta connexion.';
  const message = error.error?.message;
  if ([400, 403, 404, 409, 503].includes(error.status) && typeof message === 'string' && message) return message;
  return 'L’action n’a pas pu être confirmée. Réessaie dans un instant.';
}

@Injectable({ providedIn: 'root' })
export class LoyaltyService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiBaseUrl.replace(/\/+$/, '');

  // Public
  byCode(code: string): Observable<PublicProgram> { return this.get(`/public/loyalty/code/${encodeURIComponent(code)}`); }
  byProvider(id: number): Observable<PublicProgram> { return this.get(`/public/loyalty/barber/${id}`); }
  stopReminders(token: string): Observable<void> { return this.post('/public/loyalty/unsubscribe', { token }); }

  // Client
  cards(): Observable<LoyaltyCard[]> { return this.get('/loyalty/cards'); }
  scan(code: string): Observable<LoyaltyCard> { return this.post('/loyalty/scan', { code }); }
  wallet(card: number, wallet: 'google' | 'samsung'): Observable<{ url: string }> { return this.post(`/loyalty/cards/${card}/${wallet}-wallet`, null); }
  reminders(): Observable<{ enabled: boolean }> { return this.get('/loyalty/reminders'); }
  setReminders(enabled: boolean): Observable<{ enabled: boolean }> { return this.put('/loyalty/reminders', { enabled }); }

  // Salon
  program(): Observable<LoyaltyProgram> { return this.get('/loyalty/program'); }
  save(program: { active: boolean; freeService: string | null; fullService: string | null }): Observable<LoyaltyProgram> { return this.put('/loyalty/program', program); }
  pendingVisits(): Observable<PendingVisit[]> { return this.get('/loyalty/shop/visits'); }
  shopCards(): Observable<ShopCard[]> { return this.get('/loyalty/shop/cards'); }
  decide(visit: number, approve: boolean): Observable<void> { return this.post(`/loyalty/shop/visits/${visit}/${approve ? 'approve' : 'reject'}`, null); }
  useGift(gift: number): Observable<void> { return this.post(`/loyalty/shop/gifts/${gift}/use`, null); }

  private get<T>(path: string): Observable<T> { return this.http.get<T>(this.api + path).pipe(timeout(15000)); }
  private post<T>(path: string, body: unknown): Observable<T> { return this.http.post<T>(this.api + path, body).pipe(timeout(20000)); }
  private put<T>(path: string, body: unknown): Observable<T> { return this.http.put<T>(this.api + path, body).pipe(timeout(20000)); }
}
