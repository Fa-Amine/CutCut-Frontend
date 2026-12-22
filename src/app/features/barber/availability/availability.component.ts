import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputSwitchModule } from 'primeng/inputswitch';
import { MessageModule } from 'primeng/message';
import { LanguageService } from '../../../core/services/language.service';
import { AvailabilityService, DaySchedulePayload } from '../../../core/services/availability.service';
import { SessionService } from '../../../core/services/session.service';
import { BOOKING_ACCESS_DENIED, BookingAuthFailure, BookingSessionSnapshot } from '../../../core/services/booking-auth-failure';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';

/*
 * Refus du serveur sur l'enregistrement des disponibilités (POST /availability/barber/{id}/schedule).
 * 401 -> reconnexion avec retour vers cet écran ; 403 -> message connu ou « Accès refusé. » ;
 * 409/400 -> message du serveur. Aucune nouvelle tentative automatique.
 */
export const AVAILABILITY_PATH = '/barber/availability';
export const AVAILABILITY_SESSION_EXPIRED = 'Session absente ou expirée : reconnectez-vous pour gérer vos disponibilités.';
export const AVAILABILITY_KNOWN_FORBIDDEN: ReadonlySet<string> = new Set([
  'Vous ne pouvez gérer que vos propres disponibilités.',
  'Utilisez le tableau de bord Équipe pour cette action.',
]);

interface DayConfig {
  id: number;
  nameFr: string;
  nameAr: string;
  active: boolean;
  startTime: string;
  endTime: string;
  breakStart: string;
  breakEnd: string;
}

@Component({
  selector: 'app-availability',
  standalone: true,
  imports: [
    CommonModule, FormsModule, ButtonModule,
    InputSwitchModule, MessageModule,
    LoadingSpinnerComponent, ErrorAlertComponent
  ],
  templateUrl: './availability.component.html',
  styleUrl: './availability.component.css'
})
export class AvailabilityComponent implements OnInit {
  private availabilityService = inject(AvailabilityService);
  private sessionService = inject(SessionService);
  private bookingAuth = inject(BookingAuthFailure);
  langService = inject(LanguageService);

  isLoading = signal(true);
  isSaving = signal(false);
  errorMessage = signal('');
  successMessage = signal('');
  /** Résultat du dernier enregistrement, affiché près du bouton. */
  saveError = signal('');
  saveSuccess = signal('');

  // ✅ Liste des heures 00:00 -> 23:30 par tranches de 30 min (format 24h)
  hoursList: string[] = Array.from({ length: 48 }, (_, i) => {
    const h = Math.floor(i / 2);
    const m = i % 2 === 0 ? '00' : '30';
    return `${h.toString().padStart(2, '0')}:${m}`;
  });

  weeklySchedule = signal<DayConfig[]>([
    { id: 1, nameFr: 'Lundi',    nameAr: 'الإثنين',   active: true,  startTime: '08:00', endTime: '20:00', breakStart: '12:00', breakEnd: '13:00' },
    { id: 2, nameFr: 'Mardi',    nameAr: 'الثلاثاء',  active: true,  startTime: '08:00', endTime: '20:00', breakStart: '12:00', breakEnd: '13:00' },
    { id: 3, nameFr: 'Mercredi', nameAr: 'الأربعاء',  active: true,  startTime: '08:00', endTime: '20:00', breakStart: '12:00', breakEnd: '13:00' },
    { id: 4, nameFr: 'Jeudi',    nameAr: 'الخميس',    active: true,  startTime: '08:00', endTime: '20:00', breakStart: '12:00', breakEnd: '13:00' },
    { id: 5, nameFr: 'Vendredi', nameAr: 'الجمعة',    active: true,  startTime: '08:00', endTime: '20:00', breakStart: '12:00', breakEnd: '13:00' },
    { id: 6, nameFr: 'Samedi',   nameAr: 'السبت',     active: false, startTime: '09:00', endTime: '18:00', breakStart: '12:00', breakEnd: '13:00' },
    { id: 7, nameFr: 'Dimanche', nameAr: 'الأحد',     active: false, startTime: '09:00', endTime: '18:00', breakStart: '12:00', breakEnd: '13:00' },
  ]);

  private getStorageKey(userId: number | null = this.sessionService.userId()): string {
    return `schedule_${userId}`;
  }

  private saveToStorage(schedule: DayConfig[], userId: number | null = this.sessionService.userId()) {
    try {
      localStorage.setItem(this.getStorageKey(userId), JSON.stringify(schedule));
    } catch {}
  }

  private loadFromStorage(): DayConfig[] | null {
    try {
      const stored = localStorage.getItem(this.getStorageKey());
      return stored ? JSON.parse(stored) : null;
    } catch { return null; }
  }

  // ✅ Scroll en haut pour voir les messages
  private scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  getDayName(day: DayConfig): string {
    return this.langService.isArabic() ? day.nameAr : day.nameFr;
  }

  ngOnInit() {
    this.loadSavedSchedule();
  }

  loadSavedSchedule() {
    const barberId = this.sessionService.userId();
    if (!barberId) { this.isLoading.set(false); return; }

    const stored = this.loadFromStorage();
    if (stored) {
      const merged = this.weeklySchedule().map(day => {
        const saved = stored.find((s: any) => s.id === day.id);
        return saved ? { ...day, ...saved, nameFr: day.nameFr, nameAr: day.nameAr } : day;
      });
      this.weeklySchedule.set(merged);
    }

    this.availabilityService.getSchedule(barberId).subscribe({
      next: (savedSchedule) => {
        if (savedSchedule && savedSchedule.length > 0) {
          const updated = this.weeklySchedule().map(day => {
            const saved = savedSchedule.find((s: any) => s.dayOfWeek === day.id);
            if (saved) {
              return {
                ...day,
                active: saved.active,
                startTime: saved.startTime?.slice(0, 5) || day.startTime,
                endTime: saved.endTime?.slice(0, 5) || day.endTime,
                breakStart: saved.breakStart?.slice(0, 5) || day.breakStart,
                breakEnd: saved.breakEnd?.slice(0, 5) || day.breakEnd
              };
            }
            return day;
          });
          this.weeklySchedule.set(updated);
          this.saveToStorage(updated);
        }
        this.isLoading.set(false);
      },
      error: () => { this.isLoading.set(false); }
    });
  }

  applyFirstDayToAll() {
    const schedule = this.weeklySchedule();
    const firstDay = schedule.find(d => d.active) || schedule[0];

    this.weeklySchedule.update(days =>
      days.map(day => ({
        ...day,
        startTime: firstDay.startTime,
        endTime: firstDay.endTime,
        breakStart: firstDay.breakStart,
        breakEnd: firstDay.breakEnd
      }))
    );

    // ✅ Message de confirmation + scroll en haut
    this.errorMessage.set('');
    this.successMessage.set(
      this.langService.isArabic()
        ? '✅ تم تطبيق التوقيت على جميع الأيام'
        : '✅ Horaire applique a tous les jours'
    );
    this.scrollToTop();
    setTimeout(() => this.successMessage.set(''), 3000);
  }

  toggleDay(dayId: number) {
    this.weeklySchedule.update(days =>
      days.map(day => day.id === dayId ? { ...day, active: !day.active } : day)
    );
  }

  private toMinutes(time: string): number {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
  }

  private validateSchedule(schedule: DayConfig[]): string | null {
    for (const day of schedule) {
      if (!day.active) continue;

      const dayName = this.getDayName(day);
      const start = this.toMinutes(day.startTime);
      const end = this.toMinutes(day.endTime);

      if (end <= start) {
        return this.langService.isArabic()
          ? `${dayName}: وقت النهاية يجب أن يكون بعد وقت البداية.`
          : `${dayName} : l'heure de fin doit être après l'heure de début.`;
      }

      if (end - start < 60) {
        return this.langService.isArabic()
          ? `${dayName}: يجب أن تكون مدة العمل ساعة واحدة على الأقل.`
          : `${dayName} : la durée de travail doit être d'au moins 1 heure.`;
      }

      if (day.breakStart && day.breakEnd) {
        const bStart = this.toMinutes(day.breakStart);
        const bEnd = this.toMinutes(day.breakEnd);

        if (bEnd <= bStart) {
          return this.langService.isArabic()
            ? `${dayName}: نهاية الاستراحة يجب أن تكون بعد بدايتها.`
            : `${dayName} : la fin de la pause doit être après son début.`;
        }

        if (bStart < start || bEnd > end) {
          return this.langService.isArabic()
            ? `${dayName}: يجب أن تكون الاستراحة ضمن ساعات العمل.`
            : `${dayName} : la pause doit être comprise dans les heures de travail.`;
        }
      }
    }
    return null;
  }

  saveFullSchedule() {
    if (this.isSaving()) return;
    const barberId = this.sessionService.userId();
    if (!barberId) {
      this.errorMessage.set('Session expirée. Veuillez vous reconnecter.');
      this.scrollToTop();
      return;
    }

    const currentSchedule = this.weeklySchedule().map(day => ({ ...day }));

    const validationError = this.validateSchedule(currentSchedule);
    if (validationError) {
      this.successMessage.set('');
      this.errorMessage.set(validationError);
      this.scrollToTop(); // ✅ Remonte voir l'erreur
      setTimeout(() => this.errorMessage.set(''), 5000);
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set('');
    this.saveError.set('');
    this.saveSuccess.set('');

    const payload: DaySchedulePayload[] = currentSchedule.map(day => ({
      dayOfWeek: day.id,
      startTime: day.startTime,
      endTime: day.endTime,
      breakStart: day.breakStart,
      breakEnd: day.breakEnd,
      active: day.active
    }));

    // Session utilisée par la requête : une réponse tardive d'un autre compte est ignorée.
    const used = this.bookingAuth.capture();
    this.availabilityService.updateSchedule(barberId, payload).subscribe({
      next: () => {
        this.isSaving.set(false);
        if (!this.isCurrent(used)) return;
        // Copie locale seulement après la confirmation du serveur, pour le compte de la requête.
        this.saveToStorage(currentSchedule, barberId);
        this.saveSuccess.set(
          this.langService.isArabic()
            ? 'تم تحديث التوفر بنجاح.'
            : 'Disponibilités enregistrées.'
        );
      },
      error: (error) => {
        this.isSaving.set(false);
        if (!this.isCurrent(used)) return;
        const message = this.describeSaveError(error, used);
        if (message) this.saveError.set(message);
      }
    });
  }

  private isCurrent(used: BookingSessionSnapshot): boolean {
    const now = this.bookingAuth.capture();
    return now.userId === used.userId && now.token === used.token;
  }

  /** Message à afficher près du bouton, ou '' si la réponse ne concerne plus la session actuelle. */
  private describeSaveError(error: any, used: BookingSessionSnapshot): string {
    const status = error?.status;
    const reason = typeof error?.error?.message === 'string' ? error.error.message.trim() : '';
    if (status === 401) {
      const auth = this.bookingAuth.handle(error, used, AVAILABILITY_PATH);
      return auth.kind === 'expired' ? AVAILABILITY_SESSION_EXPIRED : '';
    }
    if (status === 403) {
      return AVAILABILITY_KNOWN_FORBIDDEN.has(reason) ? reason : BOOKING_ACCESS_DENIED;
    }
    if ((status === 409 || status === 400) && reason) {
      return reason;
    }
    return this.langService.isArabic()
      ? 'تعذر حفظ التوفر. حاول مرة أخرى.'
      : 'Impossible de sauvegarder. Veuillez reessayer.';
  }
}
