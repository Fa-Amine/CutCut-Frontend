export interface BarberListItem {
  professionalType?: 'CENTRE'|'INDEPENDENT';
  teamSize?: number;
  centreActivity?: string;
  id: number;
  name: string;
  shopName?: string;
  bio?: string;
  photoUrl?: string;
  price?: number;
  averageRating?: number;
  reviewCount?: number;
  address?: string;
  latitude?: number;
  longitude?: number;
  category?: string;
  // ✅ Service à domicile
  homeService?: boolean;
}

/**
 * Favori du client (GET /clients/{id}/favorites) : champs publics seulement.
 * professionalType : "CENTRE" (name = nom du centre), "INDEPENDENT", ou null pour un favori devenu caché.
 */
export interface FavoriteProfessional {
  id: number;
  name: string;
  shopName?: string | null;
  bio?: string | null;
  photoUrl?: string | null;
  price?: number | null;
  averageRating?: number | null;
  reviewCount?: number | null;
  professionalType?: 'CENTRE' | 'INDEPENDENT' | null;
}

export interface BarberDetails {
  id: number;
  name: string;
  shopName?: string;
  bio?: string;
  photoUrl?: string;
  price?: number;
  averageRating?: number;
  reviewCount?: number;
  address?: string;
  latitude?: number;
  longitude?: number;
  category?: string;
  // ✅ Service à domicile
  homeService?: boolean;
}

export interface HomeServiceRequest {
  id?: number;
  status?: string;
  diplomaUrl?: string;
  cinUrl?: string;
  selfieUrl?: string;
  rejectionReason?: string;
  barber?: {
    id: number;
    name: string;
    shopName?: string;
    photoUrl?: string;
  };
}