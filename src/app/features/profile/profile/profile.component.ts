import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AvatarModule } from 'primeng/avatar';
import { CardModule } from 'primeng/card';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { HttpClient } from '@angular/common/http';
import { LanguageService } from '../../../core/services/language.service';
import { SessionService } from '../../../core/services/session.service';
import { ProfileService, hasOwnerSession, profileSaveFailure, sameProfileSession } from '../../../core/services/profile.service';
import { BookingAuthFailure } from '../../../core/services/booking-auth-failure';
import { TeamService } from '../../../core/services/team.service';
import { ClientProfile } from '../../../core/models/profile.models';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';

const PROFILE_PATH = '/profile';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    AvatarModule, CardModule, ButtonModule,
    InputTextModule, MessageModule,
    LoadingSpinnerComponent, ErrorAlertComponent
  ],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css'
})
export class ProfileComponent {
  private sessionService = inject(SessionService);
  private profileService = inject(ProfileService);
  private fb = inject(FormBuilder);
  private http = inject(HttpClient);
  private bookingAuth = inject(BookingAuthFailure);
  private team = inject(TeamService);
  langService = inject(LanguageService);

  isLoading = signal(true);
  isSaving = signal(false);
  isEditMode = signal(false);
  isUploadingPhoto = signal(false);
  // errorMessage : échec du chargement seulement. saveError : message affiché près du bouton, formulaire conservé.
  errorMessage = signal('');
  saveError = signal('');
  successMessage = signal('');
  profile = signal<ClientProfile | null>(null);
  photoUrl = signal('');

  private readonly CLOUDINARY_CLOUD_NAME = 'delf4ovww';
  private readonly CLOUDINARY_UPLOAD_PRESET = 'barbergo_upload';

  profileForm = this.fb.group({
    name: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required]]
  });

  constructor() {
    this.loadProfile();
  }

  loadProfile() {
    const clientId = this.sessionService.userId();
    if (!clientId) {
      this.errorMessage.set('Utilisateur introuvable.');
      this.isLoading.set(false);
      return;
    }
    this.isLoading.set(true);
    this.errorMessage.set('');
    this.profileService.getClientProfile(clientId).subscribe({
      next: (response) => {
        this.profile.set(response);
        this.photoUrl.set((response as any).photoUrl || '');
        this.profileForm.patchValue({
          name: response.name,
          email: response.email,
          phone: response.phone
        });
        this.isLoading.set(false);
      },
      error: (error) => {
        this.errorMessage.set(error?.error?.message || 'Impossible de charger le profil.');
        this.isLoading.set(false);
      }
    });
  }

  // ✅ Upload photo Cloudinary
  onPhotoSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    this.isUploadingPhoto.set(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', this.CLOUDINARY_UPLOAD_PRESET);
    this.http.post<any>(
      `https://api.cloudinary.com/v1_1/${this.CLOUDINARY_CLOUD_NAME}/image/upload`,
      formData
    ).subscribe({
      next: (response) => {
        this.photoUrl.set(response.secure_url);
        this.isUploadingPhoto.set(false);
        this.successMessage.set(this.langService.isArabic() ? 'تم رفع الصورة !' : 'Photo uploadee !');
        setTimeout(() => this.successMessage.set(''), 3000);
      },
      error: () => {
        this.isUploadingPhoto.set(false);
        this.saveError.set('Impossible d\'uploader la photo.');
      }
    });
  }

  startEdit() {
    this.isEditMode.set(true);
    this.successMessage.set('');
    this.saveError.set('');
  }

  cancelEdit() {
    const profile = this.profile();
    if (profile) {
      this.profileForm.patchValue({
        name: profile.name,
        email: profile.email,
        phone: profile.phone
      });
    }
    this.isEditMode.set(false);
    this.saveError.set('');
  }

  saveProfile() {
    // Un seul envoi à la fois ; aucun renvoi automatique ni brouillon conservé hors du formulaire.
    if (this.isSaving()) return;
    const clientId = this.sessionService.userId();
    if (!clientId) {
      this.saveError.set('Utilisateur introuvable.');
      return;
    }
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    this.saveError.set('');
    this.successMessage.set('');
    // Session utilisée par la requête : une réponse tardive d'un autre compte est ignorée.
    const used = this.bookingAuth.capture();
    if (!hasOwnerSession(this.team.session(), clientId)) {
      // Requête vouée au refus 401 : reconnexion directe, sans envoi.
      this.saveError.set(profileSaveFailure({ status: 401 }, used, PROFILE_PATH, this.bookingAuth));
      return;
    }
    this.isSaving.set(true);
    this.profileService.updateClientProfile(clientId, {
      name: this.profileForm.value.name!,
      email: this.profileForm.value.email!,
      phone: this.profileForm.value.phone!,
      photoUrl: this.photoUrl()
    }).subscribe({
      next: (response) => {
        this.isSaving.set(false);
        if (!sameProfileSession(used, this.bookingAuth.capture())) return;
        this.profile.set(response);
        this.isEditMode.set(false);
        this.successMessage.set(this.langService.isArabic() ? 'تم تحديث الملف الشخصي !' : 'Profil mis a jour !');
      },
      error: (error) => {
        this.isSaving.set(false);
        if (!sameProfileSession(used, this.bookingAuth.capture())) return;
        const message = profileSaveFailure(error, used, PROFILE_PATH, this.bookingAuth);
        if (message) this.saveError.set(message);
      }
    });
  }

  getInitials(name: string): string {
    return name.split(' ').filter(Boolean).slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '').join('');
  }
}