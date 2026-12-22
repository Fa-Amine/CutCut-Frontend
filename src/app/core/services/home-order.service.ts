import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

export type HomeOrderStatus =
  | 'EXPIRED'
  | 'OPEN'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED_BY_CLIENT'
  | 'CANCELLED_BY_BARBER';

export interface CreateHomeOrderRequest {
  serviceDescription: string;
  proposedPrice: number;

  // Une adresse ou une paire de coordonnées suffit.
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;

  note?: string;
  requestedStartLocal?: string | null;
}

export interface HomeOrderResponse {
  id: number;
  clientId: number;
  clientName: string;
  barberId?: number | null;
  barberName?: string | null;
  serviceDescription: string;
  proposedPrice: number;
  agreedPrice?: number | null;

  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  note?: string | null;

  requestedStartAt?: string | null;
  requestedTimeZone?: string;

  // Échéance de recherche et horloge serveur.
  expiresAt?: string | null;
  serverNow?: string;
  status: HomeOrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface HomeOfferResponse {
  id: number;
  homeOrderId: number;
  barberId: number;
  barberName: string;
  price: number;
  message?: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN';
  createdAt: string;
  updatedAt: string;
}

@Injectable({
  providedIn: 'root',
})
export class HomeOrderService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  private readonly baseUrl = environment.apiBaseUrl.replace(/\/+$/, '');

  create(request: CreateHomeOrderRequest): Observable<HomeOrderResponse> {
    return this.authorized((headers) =>
      this.http.post<HomeOrderResponse>(
        `${this.baseUrl}/home-orders`,
        request,
        { headers }
      )
    );
  }

  get(orderId: number): Observable<HomeOrderResponse> {
    return this.authorized((headers) =>
      this.http.get<HomeOrderResponse>(
        `${this.baseUrl}/home-orders/${orderId}`,
        { headers }
      )
    );
  }

  /** Demande encore active, pour reprendre le suivi après une fermeture de l'application. */
  getActive(): Observable<HomeOrderResponse | null> {
    return this.authorized((headers) =>
      this.http.get<{ content: HomeOrderResponse[] }>(
        `${this.baseUrl}/home-orders/mine`,
        { headers, params: { page: 0, size: 20 } }
      )
    ).pipe(map(page => page.content.find(
      order => ['OPEN', 'CONFIRMED', 'IN_PROGRESS'].includes(order.status)
    ) ?? null));
  }

  getOffers(orderId: number): Observable<HomeOfferResponse[]> {
    return this.authorized((headers) =>
      this.http.get<HomeOfferResponse[]>(
        `${this.baseUrl}/home-orders/${orderId}/offers`,
        { headers }
      )
    );
  }

  acceptOffer(
    orderId: number,
    offerId: number
  ): Observable<HomeOfferResponse> {
    return this.authorized((headers) =>
      this.http.put<HomeOfferResponse>(
        `${this.baseUrl}/home-orders/${orderId}/offers/${offerId}/accept`,
        null,
        { headers }
      )
    );
  }

  cancel(orderId: number): Observable<void> {
    return this.authorized((headers) =>
      this.http.put<void>(
        `${this.baseUrl}/home-orders/${orderId}/cancel`,
        null,
        { headers }
      )
    );
  }

  private authorized<T>(
    action: (headers: HttpHeaders) => Observable<T>
  ): Observable<T> {
    const token = this.auth.getHomeServiceToken();

    if (!token) {
      return throwError(
        () => new Error(
          'Reconnecte-toi pour utiliser le service à domicile.'
        )
      );
    }

    return action(
      new HttpHeaders({
        Authorization: `Bearer ${token}`,
      })
    );
  }
}