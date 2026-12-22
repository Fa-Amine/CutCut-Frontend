import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CancelBookingRequest,
  CompleteBookingRequest,
  CreateBookingRequest,
  ClientBooking,
  ProfessionalBooking
} from '../models/booking.models';

export interface WalletTransaction {
  id: number;
  type: 'COMMISSION' | 'REFUND' | 'WITHDRAWAL';
  amount: number;
  description: string;
  createdAt: string;
  bookingId?: number;
}

@Injectable({
  providedIn: 'root'
})
export class BookingService {
  private http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  createBooking(payload: CreateBookingRequest): Observable<ClientBooking> {
    return this.http.post<ClientBooking>(`${this.baseUrl}/bookings`, payload);
  }

  getClientBookings(clientId: number): Observable<ClientBooking[]> {
    return this.http.get<ClientBooking[]>(`${this.baseUrl}/bookings/client/${clientId}`);
  }

  getBarberBookings(barberId: number): Observable<ProfessionalBooking[]> {
    return this.http.get<ProfessionalBooking[]>(`${this.baseUrl}/bookings/barber/${barberId}`);
  }

  acceptBooking(bookingId: number): Observable<ProfessionalBooking> {
    return this.http.put<ProfessionalBooking>(`${this.baseUrl}/bookings/${bookingId}/accept`, {});
  }

  rejectBooking(bookingId: number): Observable<ProfessionalBooking> {
    return this.http.put<ProfessionalBooking>(`${this.baseUrl}/bookings/${bookingId}/reject`, {});
  }

  cancelBookingByBarber(bookingId: number, barberId: number): Observable<ProfessionalBooking> {
    return this.http.put<ProfessionalBooking>(`${this.baseUrl}/bookings/${bookingId}/cancel-by-barber`, { barberId });
  }

  completeBookingByBarber(bookingId: number, payload: CompleteBookingRequest): Observable<ProfessionalBooking> {
    return this.http.put<ProfessionalBooking>(`${this.baseUrl}/bookings/${bookingId}/complete`, payload);
  }

  cancelBookingByClient(bookingId: number, payload: CancelBookingRequest): Observable<ClientBooking> {
    return this.http.put<ClientBooking>(`${this.baseUrl}/bookings/${bookingId}/cancel`, payload);
  }

  getWalletTransactions(barberId: number): Observable<WalletTransaction[]> {
    return this.http.get<WalletTransaction[]>(`${this.baseUrl}/barbers/${barberId}/wallet/transactions`);
  }
}