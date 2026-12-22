import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AvatarModule } from 'primeng/avatar';
import { CardModule } from 'primeng/card';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { ImageService, imageError } from '../../../core/services/image.service';
import { MediaPipe } from '../../../shared/media.pipe';
import { AccountLegalComponent } from '../../../shared/account-legal.component';
import { LanguageService } from '../../../core/services/language.service';
import { SessionService } from '../../../core/services/session.service';
import { ProfileService } from '../../../core/services/profile.service';
import { ClientProfile } from '../../../core/models/profile.models';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    AvatarModule, CardModule, ButtonModule,
    InputTextModule, MessageModule,
    LoadingSpinnerComponent, ErrorAlertComponent, MediaPipe, AccountLegalComponent
  ],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.css'
})
export class ProfileComponent {
  private sessionService = inject(SessionService);
  private profileService = inject(ProfileService);
  private fb = inject(FormBuilder);
  private images = inject(ImageService);
  langService = inject(LanguageService);

  isLoading = signal(true);
  isSaving = signal(false);
  isEditMode = signal(false);
  isUploadingPhoto = signal(false);
  errorMessage = signal('');
  successMessage = signal('');
  profile = signal<ClientProfile | null>(null);
  photoUrl = signal('');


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

  onPhotoSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    input.value = '';
    this.isUploadingPhoto.set(true);
    this.errorMessage.set('');
    this.images.upload(file).then(url => {
      this.photoUrl.set(url);
      this.successMessage.set(this.langService.isArabic() ? 'الصورة جاهزة. احفظ ملفك لتأكيدها.' : 'Photo prête. Enregistre ton profil pour la garder.');
    }).catch(error => this.errorMessage.set(this.langService.tr(imageError(error))))
      .finally(() => this.isUploadingPhoto.set(false));
  }

  startEdit() {
    this.isEditMode.set(true);
    this.successMessage.set('');
    this.errorMessage.set('');
  }

  cancelEdit() {
    const profile = this.profile();
    if (profile) {
      this.profileForm.patchValue({
        name: profile.name,
        email: profile.email,
        phone: profile.phone
      });
      this.photoUrl.set(profile.photoUrl || '');
    }
    this.isEditMode.set(false);
    this.errorMessage.set('');
  }

  saveProfile() {
    const clientId = this.sessionService.userId();
    if (!clientId) {
      this.errorMessage.set('Utilisateur introuvable.');
      return;
    }
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    this.isSaving.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    this.profileService.updateClientProfile(clientId, {
      name: this.profileForm.value.name!,
      email: this.profileForm.value.email!,
      phone: this.profileForm.value.phone!,
      photoUrl: this.photoUrl()
    }).subscribe({
      next: (response) => {
        this.profile.set(response);
        this.isSaving.set(false);
        this.isEditMode.set(false);
        this.successMessage.set(this.langService.isArabic() ? 'تم تحديث الملف الشخصي !' : 'Profil mis a jour !');
      },
      error: (error) => {
        this.isSaving.set(false);
        this.errorMessage.set(error?.error?.message || 'Impossible de mettre a jour le profil.');
      }
    });
  }

  getInitials(name: string): string {
    return name.split(' ').filter(Boolean).slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '').join('');
  }
}