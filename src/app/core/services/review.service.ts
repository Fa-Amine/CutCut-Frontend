import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/** Vue publique d'un avis : client.name est calculé par le serveur (« Karim B. » ou « Client »). */
export interface Review {
  id: number;
  stars: number;
  comment: string | null;
  createdAt: string;
  client: { name: string };
}

/** Corps de POST /api/reviews : le client et le professionnel sont déduits par le serveur. */
export interface NewReview {
  bookingId: number;
  stars: number;
  comment?: string;
}

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl;

  addReview(review: NewReview) {
    const body: NewReview = { bookingId: review.bookingId, stars: review.stars };
    if (review.comment) body.comment = review.comment;
    return this.http.post<Review>(`${this.base}/reviews`, body);
  }

  getBarberReviews(barberId: number) {
    return this.http.get<Review[]>(`${this.base}/reviews/barber/${barberId}`);
  }

  hasReview(bookingId: number) {
    return this.http.get<boolean>(`${this.base}/reviews/booking/${bookingId}/exists`);
  }
}
