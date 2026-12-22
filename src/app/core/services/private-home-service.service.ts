import { Injectable, computed, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { SessionService } from './session.service';
import { AdminDashboardResponse } from '../models/admin.models';
import { environment } from '../../../environments/environment';

export type HomeDocumentType = 'selfie' | 'diploma' | 'cin-front' | 'cin-back';
export interface HomeDossier {
  id: number; barberId: number; barberName: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  city: string | null; experienceYears: number | null; experienceDescription: string | null;
  rejectionReason: string | null; createdAt: string; updatedAt: string; reviewedAt: string | null;
}
export interface HomeAccess { barberId: number; homeServiceEnabled: boolean; dossier: HomeDossier | null; }
export interface HomeApplication {
  city: string; experienceYears: number; experienceDescription: string;
  selfie: File; diploma: File; cinFront: File; cinBack: File;
}

/** Dossiers « à domicile » et administration. La session est ajoutée par l'intercepteur, comme partout. */
@Injectable({ providedIn: 'root' })
export class PrivateHomeService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly api = environment.apiBaseUrl.replace(/\/$/, '');
  private readonly base = this.api + '/home-service';
  readonly ready = computed(() => this.session.isBarber() || this.session.isAdmin());

  access(): Observable<HomeAccess> {
    return this.http.get<HomeAccess>(this.base + '/access');
  }

  submit(application: HomeApplication): Observable<HomeDossier> {
    const body = new FormData();
    body.append('city', application.city.trim());
    body.append('experienceYears', String(application.experienceYears));
    body.append('experienceDescription', application.experienceDescription.trim());
    body.append('selfie', application.selfie);
    body.append('diploma', application.diploma);
    body.append('cinFront', application.cinFront);
    body.append('cinBack', application.cinBack);
    return this.http.post<HomeDossier>(this.base + '/application', body);
  }

  adminDashboard(): Observable<AdminDashboardResponse> {
    return this.http.get<AdminDashboardResponse>(this.api + '/admin/dashboard');
  }

  dossiers(): Observable<HomeDossier[]> {
    return this.http.get<HomeDossier[]>(this.base + '/all');
  }
  approve(id: number): Observable<HomeDossier> {
    return this.http.put<HomeDossier>(this.base + '/approve/' + id, {});
  }
  reject(id: number, reason: string): Observable<HomeDossier> {
    return this.http.put<HomeDossier>(this.base + '/reject/' + id, {reason: reason.trim()});
  }
  document(id: number, type: HomeDocumentType): Observable<Blob> {
    return this.http.get(this.base + '/' + id + '/documents/' + type, { responseType: 'blob' });
  }
}

export function privateHomeError(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (status === 401) return 'Session expirée. Reconnecte-toi depuis la page de connexion.';
  if (status === 403) return 'Ton compte ne peut pas effectuer cette action.';
  if (status === 404 || status === 405) return 'Cette fonction privée est indisponible sur le serveur. Vérifie le déploiement du backend.';
  if (status === 409) return 'Le dossier a déjà changé de statut ou doit être complété. Actualise avant de continuer.';
  if (status === 413) return 'Les fichiers dépassent la limite du serveur. Réduis leur taille.';
  if (status === 400) return 'Dossier invalide : vérifie les champs et les quatre photos JPEG/PNG (5 Mo, 12 mégapixels et 6000 pixels par côté maximum).';
  return 'Opération impossible. Vérifie ta connexion puis réessaie.';
}
