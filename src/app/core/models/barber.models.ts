export interface BarberListItem {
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
  homeService?: boolean;
  professionalType?: 'CENTRE' | 'INDEPENDENT';
  teamSize?: number;
  city?: string | null;
  centreActivity?: string | null;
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
