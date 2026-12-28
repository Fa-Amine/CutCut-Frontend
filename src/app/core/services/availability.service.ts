import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AvailabilitySlot } from '../models/availability.models';

/** Copie locale du planning d'un compte (affichage seulement, jamais une preuve de chargement). */
export function scheduleStorageKey(userId: number): string {
  return `schedule_${userId}`;
}

export interface DaySchedulePayload {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  breakStart: string;
  breakEnd: string;
  active: boolean;
}

export interface BarberScheduleResponse {
  id: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  breakStart: string;
  breakEnd: string;
  active: boolean;
}

@Injectable({ providedIn: 'root' })
export class AvailabilityService {
  private http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  getAvailableSlotsByBarber(barberId: number): Observable<AvailabilitySlot[]> {
    return this.http.get<AvailabilitySlot[]>(`${this.baseUrl}/availability/barber/${barberId}`);
  }

  // ✅ Récupérer le schedule sauvegardé
  getSchedule(barberId: number): Observable<BarberScheduleResponse[]> {
    return this.http.get<BarberScheduleResponse[]>(`${this.baseUrl}/availability/barber/${barberId}/schedule`);
  }

  updateSchedule(barberId: number, payload: DaySchedulePayload[]): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/availability/barber/${barberId}/schedule`, payload);
  }
}