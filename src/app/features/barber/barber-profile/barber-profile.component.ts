import { Component, inject, signal, AfterViewChecked, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, FormsModule, Validators } from '@angular/forms';
import { QRCodeComponent } from 'angularx-qrcode';
import { AvatarModule } from 'primeng/avatar';
import { CardModule } from 'primeng/card';
import { TagModule } from 'primeng/tag';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { TextareaModule } from 'primeng/textarea';
import { MessageModule } from 'primeng/message';
import { HttpClient } from '@angular/common/http';
import { LanguageService } from '../../../core/services/language.service';
import { SessionService } from '../../../core/services/session.service';
import { ProfileService, hasOwnerSession, profileLoadFailure, profileSaveFailure, sameProfileSession } from '../../../core/services/profile.service';
import { BookingAuthFailure, BookingSessionSnapshot } from '../../../core/services/booking-auth-failure';
import { TeamService } from '../../../core/services/team.service';
import { BarberProfile } from '../../../core/models/profile.models';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { ErrorAlertComponent } from '../../../shared/components/error-alert/error-alert.component';
import { SafeUrlPipe } from '../../../core/pipes/safe-url.pipe';
import { BarberPhotoService, BarberPhoto } from '../../../core/services/barber-photo.service';
import { BarberServiceService } from '../../../core/services/barber-service.service';
import { BarberServiceItem } from '../../../core/models/booking.models';

const BARBER_PROFILE_PATH = '/barber/profile';

declare const L: any;

interface PredefinedServiceItem {
  id: string;
  name: string;
  nameAr: string;
  icon: string;
  isImage: boolean;
}

@Component({
  selector: 'app-barber-profile',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule, FormsModule, RouterLink,
    AvatarModule, CardModule, TagModule, ButtonModule,
    InputTextModule, InputNumberModule, TextareaModule, MessageModule,
    LoadingSpinnerComponent, ErrorAlertComponent, SafeUrlPipe, QRCodeComponent
  ],
  templateUrl: './barber-profile.component.html',
  styleUrl: './barber-profile.component.css'
})
export class BarberProfileComponent implements AfterViewChecked {
  private sessionService = inject(SessionService);
  private profileService = inject(ProfileService);
  private barberPhotoService = inject(BarberPhotoService);
  private barberServiceService = inject(BarberServiceService);
  private fb = inject(FormBuilder);
  private http = inject(HttpClient);
  private bookingAuth = inject(BookingAuthFailure);
  private team = inject(TeamService);
  langService = inject(LanguageService);

  isLoading = signal(true);
  showQr = signal(false);
  qrUrl = computed(() => `${window.location.origin}/barbers/${this.sessionService.userId()}`);
  isSaving = signal(false);
  isEditMode = signal(false);
  isUploadingPhoto = signal(false);
  isUploadingGallery = signal(false);
  isLocating = signal(false);
  // errorMessage : échec du chargement seulement. saveError : message près du bouton, formulaire conservé.
  errorMessage = signal('');
  saveError = signal('');
  successMessage = signal('');
  locationError = signal('');
  profile = signal<BarberProfile | null>(null);
  // Numéro du dernier chargement de GET /barbers/me lancé.
  private loadSeq = 0;
  mapUrl = signal('');
  photos = signal<BarberPhoto[]>([]);
  newCaption = signal('');

  // Preview photo avant sauvegarde
  previewPhotoUrl = signal('');

  barberServices = signal<BarberServiceItem[]>([]);
  showAddService = signal(false);
  editingServiceId = signal<number | null>(null);
  newServiceName = '';
  newServicePrice: number = 0;
  newServiceDescription = '';
  newServiceImageUrl = signal('');
  isUploadingServiceImage = signal(false);

  selectedPredefinedService = signal<PredefinedServiceItem | null>(null);
  predefinedServicePrice: number = 0;
  showPredefinedPriceInput = signal(false);

  private editMap: any = null;
  private editMarker: any = null;
  private mapInitialized = false;

  private readonly CLOUDINARY_CLOUD_NAME = 'delf4ovww';
  private readonly CLOUDINARY_UPLOAD_PRESET = 'barbergo_upload';

  predefinedServicesList: PredefinedServiceItem[] = [
    { id: 'coupe', name: 'Coupe de cheveux', nameAr: 'قصة شعر', icon: '/images/services/service-coupe.png', isImage: true },
    { id: 'barbe', name: 'Barbe', nameAr: 'حلاقة اللحية', icon: '/images/services/service-barbe.png', isImage: true },
    { id: 'brushing', name: 'Brushing', nameAr: 'مكواة الشعر', icon: '/images/services/service-brushing.png', isImage: true },
    { id: 'keratine', name: 'Keratine / Proteine', nameAr: 'كيراتين / بروتين', icon: '/images/services/service-keratine.png', isImage: true },
    { id: 'soin', name: 'Soin du visage', nameAr: 'عناية بالوجه', icon: '🧖', isImage: false }
  ];

  profileForm = this.fb.group({
    name: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required]],
    shopName: ['', [Validators.required]],
    bio: [''],
    photoUrl: [''],
    price: [0, [Validators.required]],
    address: [''],
    latitude: [null as number | null],
    longitude: [null as number | null]
  });

  constructor() {
    this.loadLeaflet();
    this.loadProfile();
  }

  loadLeaflet() {
    if (!(window as any).L) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      document.head.appendChild(script);
    }
  }

  ngAfterViewChecked() {
    if (this.isEditMode() && !this.mapInitialized) {
      const mapEl = document.getElementById('edit-map');
      if (mapEl && (window as any).L) this.initEditMap();
    }
    if (!this.isEditMode()) {
      this.mapInitialized = false;
      if (this.editMap) {
        this.editMap.remove();
        this.editMap = null;
        this.editMarker = null;
      }
    }
  }

  initEditMap() {
    this.mapInitialized = true;
    const lat = this.profileForm.value.latitude || 33.5731;
    const lng = this.profileForm.value.longitude || -7.5898;
    this.editMap = L.map('edit-map').setView([lat, lng], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap'
    }).addTo(this.editMap);
    if (this.profileForm.value.latitude && this.profileForm.value.longitude) {
      this.editMarker = L.marker([lat, lng]).addTo(this.editMap);
    }
    this.editMap.on('click', (e: any) => {
      const { lat, lng } = e.latlng;
      if (this.editMarker) {
        this.editMarker.setLatLng([lat, lng]);
      } else {
        this.editMarker = L.marker([lat, lng]).addTo(this.editMap);
      }
      this.profileForm.patchValue({ latitude: lat, longitude: lng });
      this.http.get<any>(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`
      ).subscribe({
        next: (result) => {
          if (result?.display_name) {
            this.profileForm.patchValue({ address: result.display_name });
          }
        }
      });
    });
  }

  useMyLocation() {
    this.locationError.set('');
    if (!navigator.geolocation) {
      this.locationError.set('La geolocalisation n\'est pas supportee.');
      return;
    }
    this.isLocating.set(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        this.profileForm.patchValue({ latitude: lat, longitude: lng });
        if (this.editMap) {
          this.editMap.setView([lat, lng], 17);
          if (this.editMarker) {
            this.editMarker.setLatLng([lat, lng]);
          } else {
            this.editMarker = L.marker([lat, lng]).addTo(this.editMap);
          }
        }
        this.http.get<any>(
          `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`
        ).subscribe({
          next: (result) => {
            if (result?.display_name) {
              this.profileForm.patchValue({ address: result.display_name });
            }
          }
        });
        this.isLocating.set(false);
        this.successMessage.set('Position detectee !');
        setTimeout(() => this.successMessage.set(''), 3000);
      },
      (error) => {
        this.isLocating.set(false);
        switch (error.code) {
          case error.PERMISSION_DENIED:
            this.locationError.set('Acces a la localisation refuse.');
            break;
          default:
            this.locationError.set('Impossible de detecter la position.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  loadServices(barberId: number) {
    this.barberServiceService.getServices(barberId).subscribe({
      next: (services) => this.barberServices.set(services),
      error: () => {}
    });
  }

  selectPredefinedService(service: PredefinedServiceItem) {
    this.selectedPredefinedService.set(service);
    this.predefinedServicePrice = 0;
    this.showPredefinedPriceInput.set(true);
    this.showAddService.set(false);
  }

  confirmPredefinedService() {
    const service = this.selectedPredefinedService();
    const barberId = this.sessionService.userId();
    if (!service || !barberId || !this.predefinedServicePrice) return;
    const imageUrl = service.isImage ? service.icon : '';
    const payload = {
      name: this.langService.isArabic() ? service.nameAr : service.name,
      price: this.predefinedServicePrice,
      imageUrl: imageUrl
    };
    this.barberServiceService.addService(barberId, payload).subscribe({
      next: (newService) => {
        this.barberServices.update(services => [...services, newService]);
        this.cancelPredefinedForm();
        this.successMessage.set('Service ajoute !');
        setTimeout(() => this.successMessage.set(''), 3000);
      }
    });
  }

  cancelPredefinedForm() {
    this.selectedPredefinedService.set(null);
    this.predefinedServicePrice = 0;
    this.showPredefinedPriceInput.set(false);
  }

  onServiceImageSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    this.isUploadingServiceImage.set(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', this.CLOUDINARY_UPLOAD_PRESET);
    this.http.post<any>(
      `https://api.cloudinary.com/v1_1/${this.CLOUDINARY_CLOUD_NAME}/image/upload`,
      formData
    ).subscribe({
      next: (response) => {
        this.newServiceImageUrl.set(response.secure_url);
        this.isUploadingServiceImage.set(false);
      },
      error: () => { this.isUploadingServiceImage.set(false); }
    });
  }

  saveService() {
    const barberId = this.sessionService.userId();
    if (!barberId || !this.newServiceName || !this.newServicePrice) return;
    const payload = {
      name: this.newServiceName,
      price: this.newServicePrice,
      description: this.newServiceDescription || '',
      imageUrl: this.newServiceImageUrl()
    };
    if (this.editingServiceId()) {
      this.barberServiceService.updateService(barberId, this.editingServiceId()!, payload).subscribe({
        next: (updated) => {
          this.barberServices.update(services =>
            services.map(s => s.id === updated.id ? updated : s)
          );
          this.cancelServiceForm();
          this.successMessage.set('Service modifie !');
          setTimeout(() => this.successMessage.set(''), 3000);
        }
      });
    } else {
      this.barberServiceService.addService(barberId, payload).subscribe({
        next: (newService) => {
          this.barberServices.update(services => [...services, newService]);
          this.cancelServiceForm();
          this.successMessage.set('Service ajoute !');
          setTimeout(() => this.successMessage.set(''), 3000);
        }
      });
    }
  }

  editService(service: BarberServiceItem) {
    this.editingServiceId.set(service.id);
    this.newServiceName = service.name;
    this.newServicePrice = service.price;
    this.newServiceDescription = (service as any).description || '';
    this.newServiceImageUrl.set(service.imageUrl || '');
    this.showAddService.set(true);
    this.cancelPredefinedForm();
  }

  deleteService(serviceId: number) {
    const barberId = this.sessionService.userId();
    if (!barberId) return;
    this.barberServiceService.deleteService(barberId, serviceId).subscribe({
      next: () => {
        this.barberServices.update(services => services.filter(s => s.id !== serviceId));
        this.successMessage.set('Service supprime !');
        setTimeout(() => this.successMessage.set(''), 3000);
      }
    });
  }

  cancelServiceForm() {
    this.showAddService.set(false);
    this.editingServiceId.set(null);
    this.newServiceName = '';
    this.newServicePrice = 0;
    this.newServiceDescription = '';
    this.newServiceImageUrl.set('');
  }

  // ✅ Upload photo avec preview immédiat
  onPhotoSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];

    // Preview local immédiat
    const reader = new FileReader();
    reader.onload = (e) => {
      this.previewPhotoUrl.set(e.target?.result as string);
    };
    reader.readAsDataURL(file);

    this.isUploadingPhoto.set(true);
    this.saveError.set('');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', this.CLOUDINARY_UPLOAD_PRESET);
    this.http.post<any>(
      `https://api.cloudinary.com/v1_1/${this.CLOUDINARY_CLOUD_NAME}/image/upload`,
      formData
    ).subscribe({
      next: (response) => {
        this.profileForm.patchValue({ photoUrl: response.secure_url });
        this.previewPhotoUrl.set('');
        this.isUploadingPhoto.set(false);
        this.successMessage.set('Photo uploadee !');
        setTimeout(() => this.successMessage.set(''), 3000);
      },
      error: () => {
        this.previewPhotoUrl.set('');
        this.isUploadingPhoto.set(false);
        this.saveError.set('Impossible d\'uploader la photo.');
      }
    });
  }

  onGalleryPhotoSelected(event: Event, category: string) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const files = Array.from(input.files);
    const barberId = this.sessionService.userId();
    if (!barberId) return;

    this.isUploadingGallery.set(true);
    let completed = 0;

    files.forEach(file => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('upload_preset', this.CLOUDINARY_UPLOAD_PRESET);
      this.http.post<any>(
        `https://api.cloudinary.com/v1_1/${this.CLOUDINARY_CLOUD_NAME}/image/upload`,
        formData
      ).subscribe({
        next: (response) => {
          this.barberPhotoService.addBarberPhoto(
            barberId, response.secure_url, this.newCaption(), category
          ).subscribe({
            next: (photo) => {
              this.photos.update(photos => [photo, ...photos]);
              completed++;
              if (completed === files.length) {
                this.newCaption.set('');
                this.isUploadingGallery.set(false);
                this.successMessage.set(`${files.length} photo(s) ajoutée(s) !`);
                setTimeout(() => this.successMessage.set(''), 3000);
              }
            },
            error: () => {
              completed++;
              if (completed === files.length) this.isUploadingGallery.set(false);
            }
          });
        },
        error: () => {
          completed++;
          if (completed === files.length) this.isUploadingGallery.set(false);
        }
      });
    });
  }

  deletePhoto(photoId: number) {
    const barberId = this.sessionService.userId();
    if (!barberId) return;
    this.barberPhotoService.deleteBarberPhoto(barberId, photoId).subscribe({
      next: () => {
        this.photos.update(photos => photos.filter(p => p.id !== photoId));
        this.successMessage.set('Photo supprimee !');
        setTimeout(() => this.successMessage.set(''), 3000);
      }
    });
  }

  /**
   * Réponse de GET /barbers/me encore applicable : dernier chargement lancé ET même compte/jeton qu'à l'envoi.
   * Sinon, rien n'est modifié ; l'indicateur n'est remis à faux que si aucun chargement plus récent n'est en cours.
   */
  private acceptLoadResponse(seq: number, used: BookingSessionSnapshot): boolean {
    if (seq !== this.loadSeq) return false;
    if (!sameProfileSession(used, this.bookingAuth.capture())) {
      this.isLoading.set(false);
      return false;
    }
    return true;
  }

  loadProfile() {
    // Tout nouvel appel rend obsolètes les réponses des chargements précédents.
    const seq = ++this.loadSeq;
    const barberId = this.sessionService.userId();
    if (!barberId) {
      this.errorMessage.set('Professionnel de beauté introuvable.');
      this.isLoading.set(false);
      return;
    }
    this.isLoading.set(true);
    this.errorMessage.set('');
    // Session utilisée par la requête : une réponse tardive d'un autre compte est ignorée.
    const used = this.bookingAuth.capture();
    // GET /barbers/me : identité tirée de la session côté serveur. Formulaire, photos et services seulement après succès.
    this.profileService.getBarberProfile().subscribe({
      next: (response) => {
        // Réponse d'un autre compte ou d'un chargement dépassé : ni formulaire, ni photos, ni services.
        if (!this.acceptLoadResponse(seq, used)) return;
        this.profile.set(response);
        this.profileForm.patchValue({
          name: response.name,
          email: response.email,
          phone: response.phone,
          shopName: response.shopName || '',
          bio: response.bio || '',
          photoUrl: response.photoUrl || '',
          price: response.price ?? 0,
          address: response.address || '',
          latitude: response.latitude ?? null,
          longitude: response.longitude ?? null
        });
        this.updateMapUrl(response.latitude, response.longitude);
        this.isLoading.set(false);
        this.loadPhotos(response.id);
        this.loadServices(response.id);
      },
      error: (error) => {
        // Erreur tardive d'un autre compte (401, 403, 5xx…) : aucun message, aucune déconnexion.
        if (!this.acceptLoadResponse(seq, used)) return;
        // 401 : reconnexion ; 403 : « Accès refusé. » (app-error-alert, role="alert") ; autre : message actuel. Aucune nouvelle tentative.
        this.errorMessage.set(profileLoadFailure(error, used, BARBER_PROFILE_PATH, this.bookingAuth,
          error?.error?.message || 'Impossible de charger le profil professionnel de beauté.'));
        this.isLoading.set(false);
      }
    });
  }

  loadPhotos(barberId: number) {
    this.barberPhotoService.getBarberPhotos(barberId).subscribe({
      next: (photos) => this.photos.set(photos),
      error: () => {}
    });
  }

  updateMapUrl(lat?: number, lng?: number) {
    if (lat && lng) {
      this.mapUrl.set(
        `https://www.openstreetmap.org/export/embed.html?bbox=${lng-0.01},${lat-0.01},${lng+0.01},${lat+0.01}&layer=mapnik&marker=${lat},${lng}`
      );
    } else {
      this.mapUrl.set('');
    }
  }

  startEdit() {
    this.isEditMode.set(true);
    this.mapInitialized = false;
    this.successMessage.set('');
    this.saveError.set('');
    this.locationError.set('');
    this.previewPhotoUrl.set('');
  }

  cancelEdit() {
    const profile = this.profile();
    if (profile) {
      this.profileForm.patchValue({
        name: profile.name,
        email: profile.email,
        phone: profile.phone,
        shopName: profile.shopName || '',
        bio: profile.bio || '',
        photoUrl: profile.photoUrl || '',
        price: profile.price ?? 0,
        address: profile.address || '',
        latitude: profile.latitude ?? null,
        longitude: profile.longitude ?? null
      });
      this.updateMapUrl(profile.latitude, profile.longitude);
    }
    this.isEditMode.set(false);
    this.saveError.set('');
    this.locationError.set('');
    this.previewPhotoUrl.set('');
  }

  saveProfile() {
    // Un seul envoi à la fois ; aucun renvoi automatique ni brouillon conservé hors du formulaire.
    if (this.isSaving()) return;
    const barberId = this.sessionService.userId();
    if (!barberId) {
      this.saveError.set('Professionnel de beauté introuvable.');
      return;
    }
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      this.saveError.set('Veuillez remplir tous les champs obligatoires.');
      return;
    }
    if (this.isUploadingPhoto()) {
      this.saveError.set('Veuillez attendre la fin de l\'upload de la photo.');
      return;
    }
    this.saveError.set('');
    this.successMessage.set('');
    // Session utilisée par la requête : une réponse tardive d'un autre compte est ignorée.
    const used = this.bookingAuth.capture();
    if (!hasOwnerSession(this.team.session(), barberId)) {
      // Requête vouée au refus 401 : reconnexion directe, sans envoi.
      this.saveError.set(profileSaveFailure({ status: 401 }, used, BARBER_PROFILE_PATH, this.bookingAuth));
      return;
    }
    this.isSaving.set(true);
    this.profileService.updateBarberProfile(barberId, {
      name: this.profileForm.value.name!,
      email: this.profileForm.value.email!,
      phone: this.profileForm.value.phone!,
      shopName: this.profileForm.value.shopName!,
      bio: this.profileForm.value.bio || '',
      photoUrl: this.profileForm.value.photoUrl || '',
      price: Number(this.profileForm.value.price),
      address: this.profileForm.value.address || '',
      latitude: this.profileForm.value.latitude ?? undefined,
      longitude: this.profileForm.value.longitude ?? undefined
    }).subscribe({
      next: (response) => {
        this.isSaving.set(false);
        if (!sameProfileSession(used, this.bookingAuth.capture())) return;
        this.profile.set(response);
        this.updateMapUrl(response.latitude, response.longitude);
        this.isEditMode.set(false);
        this.successMessage.set('Profil mis a jour avec succes !');
        setTimeout(() => this.successMessage.set(''), 4000);
      },
      error: (error) => {
        this.isSaving.set(false);
        if (!sameProfileSession(used, this.bookingAuth.capture())) return;
        const message = profileSaveFailure(error, used, BARBER_PROFILE_PATH, this.bookingAuth);
        if (message) this.saveError.set(message);
      }
    });
  }

  getInitials(name: string): string {
    return name.split(' ').filter(Boolean).slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '').join('');
  }

  // ✅ Photo à afficher (preview ou photo sauvegardée)
  get displayPhotoUrl(): string {
    return this.previewPhotoUrl() || this.profileForm.value.photoUrl || this.profile()?.photoUrl || '';
  }
}