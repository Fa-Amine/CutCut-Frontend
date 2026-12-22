import type * as Leaflet from 'leaflet';
import { environment } from '../../environments/environment';

/** Point d'entrée unique du fond de carte : changer de fournisseur se fait dans environment.mapTiles. */
export function addMapTiles(L: Pick<typeof Leaflet, 'tileLayer'>, map: Leaflet.Map): void {
  const { url, attribution, maxZoom } = environment.mapTiles;
  L.tileLayer(url, { attribution, maxZoom }).addTo(map);
}

/** Fès, première ville de CutCut : centre par défaut quand la position n'est pas partagée. */
export const DEFAULT_CENTER: [number, number] = [34.0331, -5.0003];
