export type UserRole = 'CLIENT' | 'BARBER' | 'ADMIN';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterClientRequest {
  name: string;
  email: string;
  phone: string;
  password: string;
}

// ✅ Interface service pour l'onboarding
export interface OnboardingService {
  name: string;
  price: number;
  description?: string;
}

export interface RegisterBarberRequest {
  name: string;
  email: string;
  phone: string;
  password: string;
  shopName: string;
  bio?: string;
  photoUrl?: string;
  price: number;
  category?: string;
  // ✅ Services onboarding
  services?: OnboardingService[];
}

export type EstablishmentActivity = 'COIFFURE' | 'ESTHETIQUE' | 'ONGLERIE' | 'SPA' | 'MULTI';

export interface RegisterEstablishmentRequest extends RegisterBarberRequest {
  establishmentName: string;
  activity: EstablishmentActivity;
}

export interface AuthResponse {
  homeServiceToken?: string;
  id: number;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  /** Google seulement : l'ancien mot de passe d'un email jamais confirmé a été annulé. */
  passwordRemoved?: boolean;
}

/** Aucun compte pour cette adresse Google : il manque le téléphone. */
export interface GoogleRegistrationNeeded { needsRegistration: true; name: string | null; email: string; }

/** Confirmation d'une suppression : mot de passe, ou nouvelle connexion Google. */
/** reason et comment : facultatifs, enregistrés sans lien avec la personne. */
export type DeletionProof = ({ password: string } | { googleCredential: string }) & { reason?: string; comment?: string };