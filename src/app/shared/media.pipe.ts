import { Pipe, PipeTransform } from '@angular/core';
import { environment } from '../../environments/environment';
import { centreMediaUrl } from '../core/services/centre-media';

/** Adresse complète d'une photo : celles des centres sont enregistrées relativement à l'API. */
@Pipe({ name: 'media', standalone: true })
export class MediaPipe implements PipeTransform {
  transform(path: string | null | undefined): string { return mediaUrl(path); }
}

export function mediaUrl(path: string | null | undefined): string {
  return centreMediaUrl(path, environment.apiBaseUrl);
}
