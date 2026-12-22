import { Injectable } from '@angular/core';

export interface CutCutPosition { latitude: number; longitude: number; accuracy: number; }

const MESSAGES: Record<number, string> = {
  1: 'Localisation refusée. Autorise la position pour CutCut dans les paramètres, ou choisis un emplacement sur la carte.',
  2: 'Position indisponible. Choisis la carte ou écris ton adresse.',
  3: 'La recherche de position a pris trop de temps. Vérifie que la localisation est activée puis réessaie.',
};

@Injectable({ providedIn: 'root' })
export class LocationService {
  getCurrentPosition(): Promise<CutCutPosition> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error(MESSAGES[2]));
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }),
        error => reject(new Error(MESSAGES[error.code] ?? MESSAGES[2])),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    });
  }
}
