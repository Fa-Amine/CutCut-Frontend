export interface CreateBookingRequest {
  clientId: number;
  barberId: number;
  slotId: number;
  serviceIds?: number[];
  /** Cadeau de fidélité utilisé. */
  giftId?: number;
}

export interface CancelBookingRequest {
  clientId: number;
}

export interface CompleteBookingRequest {
  barberId: number;
}

/*
 * Vues explicites renvoyées par /api/bookings (liste blanche stricte des clés).
 * - ClientBooking : POST /bookings, GET /bookings/client/{id}, PUT /bookings/{id}/cancel.
 * - ProfessionalBooking : GET /bookings/barber/{id},
 *   PUT /bookings/{id}/accept|reject|cancel-by-barber|complete.
 * barber/client valent null si le compte associé a été supprimé ; services peut être vide.
 */
export type BookingStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'CANCELLED_BY_CLIENT';

export interface BookingSlot {
  id: number;
  startTime: string;
  endTime: string;
}

export interface BookingServiceSummary {
  id: number;
  name: string;
  price: number;
}

export interface BookingBarber {
  id: number;
  name: string;
  shopName: string | null;
  photoUrl: string | null;
}

export interface BookingClient {
  id: number;
  name: string;
  phone: string | null;
}

export interface ClientBooking {
  id: number;
  status: BookingStatus;
  createdAt: string;
  servicePrice: number;
  slot: BookingSlot;
  services: BookingServiceSummary[];
  barber: BookingBarber | null;
  loyaltyGift?: string | null;
}

export interface ProfessionalBooking {
  id: number;
  status: BookingStatus;
  createdAt: string;
  confirmedAt: string | null;
  servicePrice: number;
  commissionAmount: number;
  slot: BookingSlot;
  services: BookingServiceSummary[];
  client: BookingClient | null;
  loyaltyGift?: string | null;
}

/** Prestation du catalogue d'un professionnel. */
export interface BarberServiceItem {
  id: number;
  name: string;
  price: number;
  imageUrl?: string;
  description?: string;
}
