/** Profil privé du client (GET/PUT /clients/{id}) : id, name, email, phone uniquement. */
export interface ClientProfile {
  id: number;
  name: string;
  email: string;
  phone: string;
}

/** Profil privé du propriétaire (GET /barbers/me). La fiche publique GET /barbers/{id} utilise BarberDetails. */
export interface BarberProfile {
  id: number;
  name: string;
  email: string;
  phone: string;
  shopName?: string;
  bio?: string;
  photoUrl?: string;
  price?: number;
  averageRating?: number;
  reviewCount?: number;
  walletBalance?: number;
  address?: string;
  latitude?: number;
  longitude?: number;
}

export interface UpdateClientRequest {
  name: string;
  email: string;
  phone: string;
  photoUrl?: string;
}

export interface UpdateBarberRequest {
  name: string;
  email: string;
  phone: string;
  shopName: string;
  bio?: string;
  photoUrl?: string;
  price: number;
  address?: string;
  latitude?: number;
  longitude?: number;
}