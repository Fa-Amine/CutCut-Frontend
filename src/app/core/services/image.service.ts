import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PhotoError, preparePhoto } from '../../shared/photo';

/** Photos de profil et de galerie, envoyées à l'API CutCut avec la session du propriétaire. */
@Injectable({ providedIn: 'root' })
export class ImageService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl.replace(/\/+$/, '');

  async upload(file: File): Promise<string> {
    const form = new FormData();
    form.append('file', await preparePhoto(file), 'photo.jpg');
    const { url } = await firstValueFrom(
      this.http.post<{ url: string }>(`${this.base}/images`, form).pipe(timeout(60000))
    );
    return url;
  }
}

export function imageError(error: unknown): string {
  if (error instanceof PhotoError) return error.message;
  const message = error instanceof HttpErrorResponse ? error.error?.message : null;
  return typeof message === 'string' ? message : 'La photo n’a pas pu être envoyée. Réessaie.';
}
