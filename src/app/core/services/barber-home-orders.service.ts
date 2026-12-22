import { Injectable, inject } from '@angular/core';
import {
  HttpClient,
  HttpHeaders,
  HttpParams,
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { HomeOrderResponse } from './home-order.service';

export interface AvailableHomeOrder {
  id: number;
  serviceDescription: string;
  proposedPrice: number;
  distanceKm: number;
  requestedStartAt: string | null;
  requestedTimeZone: string;
  createdAt: string;

  clientName?: string;
  expiresAt?: string | null;
  serverNow?: string;
}

export interface HomeOrderPage {
  content: AvailableHomeOrder[];
  totalElements: number;
  totalPages: number;
  number: number;
}

export interface AssignedHomeOrderPage {
  content: HomeOrderResponse[];
  totalElements: number;
  totalPages: number;
  number: number;
}

export interface SubmittedHomeOffer {
  id: number;
  homeOrderId: number;
  barberId: number;
  price: number;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN';
}

@Injectable({
  providedIn: 'root',
})
export class BarberHomeOrdersService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  private readonly apiUrl = environment.apiBaseUrl.replace(/\/+$/, '');

  getAvailable(
    latitude: number,
    longitude: number,
    radiusKm: number,
    page: number
  ): Observable<HomeOrderPage> {
    return this.authorized((headers) => {
      const params = new HttpParams()
        .set('latitude', String(latitude))
        .set('longitude', String(longitude))
        .set('radiusKm', String(radiusKm))
        .set('page', String(page))
        .set('size', '20');

      return this.http.get<HomeOrderPage>(
        `${this.apiUrl}/barber/home-orders/available`,
        { headers, params }
      );
    });
  }

  /*
   * Le backend identifie le barbier depuis son token.
   * Aucun identifiant de barbier n'est envoyé par l'application.
   */
  getMine(page = 0): Observable<AssignedHomeOrderPage> {
    return this.authorized((headers) => {
      const params = new HttpParams()
        .set('page', String(page))
        .set('size', '20');

      return this.http.get<AssignedHomeOrderPage>(
        `${this.apiUrl}/barber/home-orders/mine`,
        { headers, params }
      );
    });
  }

  getAssigned(orderId: number): Observable<HomeOrderResponse> {
    return this.authorized((headers) =>
      this.http.get<HomeOrderResponse>(
        `${this.apiUrl}/barber/home-orders/${orderId}`,
        { headers }
      )
    );
  }

  submitOffer(
    orderId: number,
    price: number
  ): Observable<SubmittedHomeOffer> {
    return this.authorized((headers) =>
      this.http.put<SubmittedHomeOffer>(
        `${this.apiUrl}/home-orders/${orderId}/offers/mine`,
        { price },
        { headers }
      )
    );
  }

  /*
   * Clôture d'une prestation déjà attribuée (204 attendu).
   * start : CONFIRMED ; complete : IN_PROGRESS ; cancel : CONFIRMED.
   * Le serveur reste seul juge des transitions et des règles financières.
   */
  start(orderId: number): Observable<void> {
    return this.lifecycle(orderId, 'start');
  }

  complete(orderId: number): Observable<void> {
    return this.lifecycle(orderId, 'complete');
  }

  cancel(orderId: number): Observable<void> {
    return this.lifecycle(orderId, 'cancel');
  }

  private lifecycle(
    orderId: number,
    action: 'start' | 'complete' | 'cancel'
  ): Observable<void> {
    return this.authorized((headers) =>
      this.http.put<void>(
        `${this.apiUrl}/home-orders/${orderId}/${action}`,
        null,
        { headers }
      )
    );
  }


  // Le token domicile est envoyé uniquement aux routes concernées.
  private authorized<T>(
    action: (headers: HttpHeaders) => Observable<T>
  ): Observable<T> {
    const token = this.auth.getHomeServiceToken();

    if (!token) {
      return throwError(() => new Error(
        'Déconnecte-toi puis reconnecte-toi pour accéder au service à domicile.'
      ));
    }

    return action(new HttpHeaders({
      Authorization: `Bearer ${token}`,
    }));
  }
}