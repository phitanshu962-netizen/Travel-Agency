/**
 * Shared package-booking helpers.
 * Used by both the booking API routes (server) and the booking UI (client),
 * so the price a traveler sees is always the price the server charges.
 */

export type BookingStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'payment_failed';

export type PaymentStatus = 'created' | 'paid' | 'failed' | 'refunded';

export const DEFAULT_USD_TO_INR = 84;
export const MAX_TRAVELERS = 50;

export interface BookingPriceConfig {
  usdToInrRate?: number;
}

export interface BookingPrice {
  currency: 'INR' | 'USD';
  currencySymbol: '₹' | '$';
  pricePerPerson: number;
  travelers: number;
  /** Subtotal in the package's own currency */
  subtotal: number;
  /** Conversion rate applied (1 for INR packages) */
  fxRate: number;
  /** Amount actually charged through Razorpay, always in INR */
  totalInr: number;
}

/** Parse a package price that may be stored as a number or a string like "₹12,999". */
export function parsePackagePrice(listing: any): number {
  const raw = listing?.cost ?? listing?.price ?? 0;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const n = parseFloat(String(raw).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

export function isInternationalPackage(listing: any): boolean {
  return listing?.packageType === 'international';
}

/** Trip length in days, from the itinerary if present, else the stored duration. */
export function getPackageDurationDays(listing: any): number {
  const fromItinerary = Array.isArray(listing?.itinerary) ? listing.itinerary.length : 0;
  const fromField = parseInt(String(listing?.duration ?? '').replace(/[^0-9]/g, ''), 10);
  return Math.max(1, fromItinerary || (Number.isFinite(fromField) ? fromField : 0) || 1);
}

export function computeBookingPrice(
  listing: any,
  travelers: number,
  config: BookingPriceConfig = {}
): BookingPrice {
  const international = isInternationalPackage(listing);
  const pricePerPerson = parsePackagePrice(listing);
  const pax = Math.max(1, Math.floor(travelers || 1));
  const subtotal = pricePerPerson * pax;
  const rate = international
    ? (config.usdToInrRate && config.usdToInrRate > 0 ? config.usdToInrRate : DEFAULT_USD_TO_INR)
    : 1;
  return {
    currency: international ? 'USD' : 'INR',
    currencySymbol: international ? '$' : '₹',
    pricePerPerson,
    travelers: pax,
    subtotal,
    fxRate: rate,
    totalInr: Math.round(subtotal * rate),
  };
}

/** YYYY-MM-DD for a date in local time. */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** End date of a trip: a 5-day trip starting on the 1st ends on the 5th. */
export function calcEndDate(startDate: string, durationDays: number): string {
  if (!startDate) return '';
  const [y, m, d] = startDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + Math.max(1, durationDays) - 1);
  return toISODate(dt);
}

export function formatBookingDate(iso?: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatBookingTime(hhmm?: string): string {
  if (!hhmm) return '';
  const [h, min] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(min || 0).padStart(2, '0')} ${suffix}`;
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

export function generateBookingReference(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `TDM-${out}`;
}

/** Convert a Firestore timestamp / Date / ISO string / millis to a Date. */
export function toDate(value: any): Date | null {
  if (!value) return null;
  if (typeof value?.toDate === 'function') return value.toDate();
  if (typeof value === 'object' && typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; badgeClass: string }
> = {
  pending_payment: { label: 'Awaiting Payment', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  confirmed: { label: 'Confirmed', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  completed: { label: 'Completed', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  cancelled: { label: 'Cancelled', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
  payment_failed: { label: 'Payment Failed', badgeClass: 'bg-red-50 text-red-700 border-red-200' },
};

export function getBookingStatusMeta(status?: string) {
  return (
    BOOKING_STATUS_META[(status as BookingStatus) || 'pending_payment'] || {
      label: status || 'Unknown',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    }
  );
}

/** Which status changes each role may make. */
export function canChangeBookingStatus(
  role: 'user' | 'agency' | 'admin',
  from: string,
  to: BookingStatus
): boolean {
  if (role === 'admin') return from !== to;
  if (role === 'agency') {
    // Bookings become 'confirmed' only when Razorpay confirms payment, so agencies
    // can complete or cancel a booking but never mark an unpaid one as confirmed.
    if (to === 'completed') return from === 'confirmed';
    if (to === 'cancelled') return from === 'confirmed' || from === 'pending_payment';
    return false;
  }
  // travelers may only abandon a booking they have not paid for
  return to === 'cancelled' && (from === 'pending_payment' || from === 'payment_failed');
}

export interface BookingInput {
  listingId: string;
  startDate: string;
  arrivalTime: string;
  endDate: string;
  departureTime: string;
  pickupPoint: string;
  dropPoint: string;
  adults: number;
  children: number;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  emergencyContact?: string;
  specialRequests?: string;
}

/** Validates the trip part (dates, times, pickup/drop, travelers). Returns an error or null. */
export function validateTripDetails(input: Partial<BookingInput>, today: string = toISODate(new Date())): string | null {
  if (!input.startDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) return 'Please choose a start date.';
  if (input.startDate < today) return 'Start date cannot be in the past.';
  if (!input.endDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) return 'Please choose an end date.';
  if (input.endDate < input.startDate) return 'End date must be on or after the start date.';
  if (!input.arrivalTime) return 'Please choose your arrival time.';
  if (!input.departureTime) return 'Please choose your departure time.';
  if (!input.pickupPoint?.trim()) return 'Please enter a pickup point.';
  if (!input.dropPoint?.trim()) return 'Please enter a drop point.';
  const adults = Math.floor(Number(input.adults) || 0);
  const children = Math.floor(Number(input.children) || 0);
  if (adults < 1) return 'At least one adult is required.';
  if (children < 0) return 'Children cannot be negative.';
  if (adults + children > MAX_TRAVELERS) return `A single booking can include at most ${MAX_TRAVELERS} travelers.`;
  return null;
}

/** Validates the lead traveler's contact details. Returns an error or null. */
export function validateContactDetails(input: Partial<BookingInput>): string | null {
  if (!input.contactName?.trim()) return 'Please enter your full name.';
  if (!input.contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail)) return 'Please enter a valid email.';
  const digits = (input.contactPhone || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return 'Please enter a valid phone number.';
  return null;
}

/** Returns an error message, or null when the whole booking input is valid. */
export function validateBookingInput(input: Partial<BookingInput>, today: string = toISODate(new Date())): string | null {
  if (!input.listingId) return 'Package is missing.';
  return validateTripDetails(input, today) || validateContactDetails(input);
}
