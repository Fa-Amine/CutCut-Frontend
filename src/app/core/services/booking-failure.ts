export type BookingFailure = 'slotTaken' | 'slotPast' | 'invalidServices' | 'sessionExpired' | 'accessDenied' | 'bookingUnknown' | 'bookingServer' | 'bookingInvalid';
/** Interpret known API reasons only; never display raw infrastructure/database errors. */
export function bookingFailure(error: unknown): BookingFailure {
  const e = error as {status?: number; name?:string; error?:{message?:string}};
  const reason = e?.error?.message;
  if (reason === 'SLOT_TAKEN' || reason === 'Slot already booked') return 'slotTaken';
  if (reason === 'SLOT_PAST') return 'slotPast';
  if (reason === 'INVALID_SERVICES') return 'invalidServices';
  // 401 : session absente ou expirée. 403 : session valide mais action refusée (pas une expiration).
  if (e?.status === 401) return 'sessionExpired';
  if (e?.status === 403) return 'accessDenied';
  if (reason === 'Client not found') return 'sessionExpired';
  if (e?.status === 0 || e?.name === 'TimeoutError') return 'bookingUnknown';
  if (!e?.status || e.status >= 500) return 'bookingServer';
  if (e.status === 409) return 'slotTaken';
  return 'bookingInvalid';
}
