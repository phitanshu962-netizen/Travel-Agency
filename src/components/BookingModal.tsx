'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  CalendarDays,
  Clock,
  MapPin,
  Users,
  User,
  Phone,
  Mail,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Minus,
  Plus,
  Luggage,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { getAuthInstance, getDbInstance } from '@/lib/firebase';
import {
  calcEndDate,
  computeBookingPrice,
  formatBookingDate,
  formatBookingTime,
  formatInr,
  getPackageDurationDays,
  isInternationalPackage,
  MAX_TRAVELERS,
  toISODate,
  validateBookingInput,
  validateContactDetails,
  validateTripDetails,
} from '@/lib/bookings';

interface BookingModalProps {
  isOpen: boolean;
  listing: any | null;
  userData?: any;
  onClose: () => void;
  /** Called after a successful payment, e.g. to open My Bookings. */
  onViewBookings?: () => void;
}

type Step = 1 | 2 | 3 | 'success';

const STEPS: { id: 1 | 2 | 3; label: string }[] = [
  { id: 1, label: 'Trip Details' },
  { id: 2, label: 'Traveler Info' },
  { id: 3, label: 'Review & Pay' },
];

const inputClass =
  'w-full bg-white border border-gray-200 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 rounded-md px-3 py-2.5 text-sm text-slate-900 transition-all placeholder:text-gray-400 shadow-xs outline-none';
const labelClass = 'text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1.5';
const primaryBtn =
  'px-5 py-2.5 rounded-md text-sm font-semibold transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-md shadow-amber-500/25 border border-amber-400/50 disabled:opacity-50 disabled:cursor-not-allowed';
const secondaryBtn =
  'px-5 py-2.5 rounded-md text-sm font-semibold transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed';

const loadRazorpayScript = () =>
  new Promise<boolean>((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as any).Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

function Counter({
  value,
  min,
  max,
  onChange,
  label,
  hint,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  label: string;
  hint: string;
}) {
  return (
    <div className="flex items-center justify-between border border-gray-200 rounded-md px-3 py-2 bg-white">
      <div>
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        <p className="text-[11px] text-slate-500">{hint}</p>
      </div>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="w-6 text-center text-sm font-bold text-slate-900">{value}</span>
        <button
          type="button"
          aria-label={`Increase ${label}`}
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export default function BookingModal({ isOpen, listing, userData, onClose, onViewBookings }: BookingModalProps) {
  const today = toISODate(new Date());
  const durationDays = useMemo(() => getPackageDurationDays(listing), [listing]);
  const international = isInternationalPackage(listing);

  const [step, setStep] = useState<Step>(1);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [usdToInrRate, setUsdToInrRate] = useState<number | undefined>(undefined);
  const [endDateTouched, setEndDateTouched] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [confirmedRef, setConfirmedRef] = useState<string>('');

  const [form, setForm] = useState({
    startDate: '',
    arrivalTime: '10:00',
    endDate: '',
    departureTime: '17:00',
    pickupPoint: '',
    dropPoint: '',
    adults: 2,
    children: 0,
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    emergencyContact: '',
    specialRequests: '',
  });

  // Reset whenever a new package is opened.
  useEffect(() => {
    if (!isOpen || !listing) return;
    const authUser = getAuthInstance()?.currentUser;
    setStep(1);
    setError(null);
    setIsProcessing(false);
    setEndDateTouched(false);
    setAcceptedTerms(false);
    setConfirmedRef('');
    setForm({
      startDate: '',
      arrivalTime: '10:00',
      endDate: '',
      departureTime: '17:00',
      pickupPoint: listing.pickUpLocation || '',
      dropPoint: listing.dropLocation || listing.pickUpLocation || '',
      adults: 2,
      children: 0,
      contactName: userData?.name || userData?.displayName || authUser?.displayName || '',
      contactEmail: userData?.email || authUser?.email || '',
      contactPhone: userData?.phone || userData?.phoneNumber || authUser?.phoneNumber || '',
      emergencyContact: '',
      specialRequests: '',
    });
  }, [isOpen, listing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // FX rate for international packages (admin/config is public-read).
  useEffect(() => {
    if (!isOpen || !international) return;
    const db = getDbInstance();
    if (!db) return;
    getDoc(doc(db, 'admin', 'config'))
      .then((snap) => {
        const rate = Number(snap.data()?.usdToInrRate);
        if (rate > 0) setUsdToInrRate(rate);
      })
      .catch(() => {});
  }, [isOpen, international]);

  // Lock background scroll while open.
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  if (!isOpen || !listing) return null;

  const travelers = form.adults + form.children;
  const price = computeBookingPrice(listing, travelers, { usdToInrRate });
  const locationName = international ? listing.countryName : listing.stateName;
  const coverImage = (Array.isArray(listing.photos) && listing.photos[0]) || listing.imageUrl || listing.image || '';

  const update = (patch: Partial<typeof form>) => {
    setError(null);
    setForm((f) => ({ ...f, ...patch }));
  };

  const onStartDateChange = (value: string) => {
    const patch: Partial<typeof form> = { startDate: value };
    if (!endDateTouched || !form.endDate || form.endDate < value) {
      patch.endDate = calcEndDate(value, durationDays);
    }
    update(patch);
  };

  const validateStep = (s: 1 | 2): string | null =>
    s === 1 ? validateTripDetails(form, today) : validateContactDetails(form);

  const goNext = () => {
    if (step === 1 || step === 2) {
      const err = validateStep(step);
      if (err) {
        setError(err);
        return;
      }
      setError(null);
      setStep((step + 1) as Step);
    }
  };

  const goBack = () => {
    setError(null);
    if (step === 2 || step === 3) setStep((step - 1) as Step);
  };

  const handlePay = async () => {
    if (!acceptedTerms) {
      setError('Please accept the booking terms to continue.');
      return;
    }
    const err = validateBookingInput({ ...form, listingId: listing.id }, today);
    if (err) {
      setError(err);
      return;
    }

    const authUser = getAuthInstance()?.currentUser;
    if (!authUser) {
      setError('Your session has expired. Please log in again.');
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      const scriptOk = await loadRazorpayScript();
      if (!scriptOk) throw new Error('Could not load Razorpay. Please check your internet connection.');

      const token = await authUser.getIdToken();
      const res = await fetch('/api/bookings/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, listingId: listing.id, clientToday: today }),
      });
      const order = await res.json();
      if (!res.ok) throw new Error(order?.error || 'Could not start the booking.');

      const verify = async (payload: Record<string, any>) => {
        const t = await authUser.getIdToken();
        const vr = await fetch('/api/bookings/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
          body: JSON.stringify({ bookingId: order.bookingId, ...payload }),
        });
        return { ok: vr.ok, data: await vr.json().catch(() => ({})) };
      };

      const rzp = new (window as any).Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: 'TripDM',
        description: `${listing.title} · ${travelers} traveler${travelers > 1 ? 's' : ''}`,
        image: '/tripdm-logo.png',
        prefill: { name: form.contactName, email: form.contactEmail, contact: form.contactPhone },
        notes: { bookingReference: order.bookingReference },
        theme: { color: '#f97316' },
        handler: async (response: any) => {
          setIsProcessing(true);
          try {
            const { ok, data } = await verify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (!ok) throw new Error(data?.error || 'Payment verification failed.');
            setConfirmedRef(data.bookingReference || order.bookingReference);
            setStep('success');
          } catch (e: any) {
            setError(
              `${e?.message || 'Payment verification failed.'} If money was deducted, your booking (${order.bookingReference}) will be confirmed automatically within a few minutes.`
            );
          } finally {
            setIsProcessing(false);
          }
        },
        modal: {
          ondismiss: () => setIsProcessing(false),
        },
      });

      rzp.on('payment.failed', (resp: any) => {
        verify({ failed: true, failureReason: resp?.error?.description }).catch(() => {});
        setError(resp?.error?.description || 'Payment failed. Please try again.');
        setIsProcessing(false);
      });

      rzp.open();
    } catch (e: any) {
      setError(e?.message || 'Something went wrong. Please try again.');
      setIsProcessing(false);
    }
  };

  const stepIndex = step === 'success' ? 4 : step;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="bg-white border border-gray-100 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 bg-orange-500/20 border border-orange-400/30 rounded-xl flex items-center justify-center text-orange-400 shrink-0">
              <Luggage className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="booking-modal-title" className="font-bold text-sm sm:text-base text-white">
                Book this Package
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">{listing.title}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isProcessing}
            aria-label="Close booking"
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors border border-slate-700 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Stepper */}
        {step !== 'success' && (
          <div className="px-4 sm:px-6 pt-4 shrink-0">
            <div className="flex items-center gap-2">
              {STEPS.map((s, i) => (
                <React.Fragment key={s.id}>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-md text-[11px] font-black flex items-center justify-center shrink-0 border ${
                        stepIndex > s.id
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : stepIndex === s.id
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500 border-amber-400 text-white'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                      }`}
                    >
                      {stepIndex > s.id ? '✓' : s.id}
                    </span>
                    <span className={`text-[11px] sm:text-xs font-semibold truncate ${stepIndex === s.id ? 'text-slate-900' : 'text-slate-500'}`}>
                      {s.label}
                    </span>
                  </div>
                  {i < STEPS.length - 1 && <div className="flex-1 h-px bg-slate-200 min-w-3" />}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
          {/* Package summary */}
          {step !== 'success' && (
            <div className="flex gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
              {coverImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={coverImage} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />
              ) : (
                <div className="w-16 h-16 rounded-lg bg-slate-200 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 line-clamp-1">{listing.title}</p>
                <p className="text-xs text-slate-500 line-clamp-1">
                  {listing.agencyName || listing.agencyData?.companyName || 'Verified Agency'}
                  {locationName ? ` · ${locationName}` : ''}
                </p>
                <p className="text-xs text-slate-700 mt-1">
                  <span className="font-bold">
                    {price.currencySymbol}
                    {price.pricePerPerson.toLocaleString('en-IN')}
                  </span>{' '}
                  per person · {durationDays} day{durationDays > 1 ? 's' : ''}
                  {durationDays > 1 ? ` / ${durationDays - 1} night${durationDays > 2 ? 's' : ''}` : ''}
                </p>
              </div>
            </div>
          )}

          {/* Step 1: trip details */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bk-start" className={labelClass}>
                    <CalendarDays className="w-3.5 h-3.5 text-orange-500" /> Start date
                  </label>
                  <input id="bk-start" type="date" min={today} value={form.startDate} onChange={(e) => onStartDateChange(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="bk-arrival" className={labelClass}>
                    <Clock className="w-3.5 h-3.5 text-orange-500" /> Arrival time
                  </label>
                  <input id="bk-arrival" type="time" value={form.arrivalTime} onChange={(e) => update({ arrivalTime: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="bk-end" className={labelClass}>
                    <CalendarDays className="w-3.5 h-3.5 text-orange-500" /> End date
                  </label>
                  <input
                    id="bk-end"
                    type="date"
                    min={form.startDate || today}
                    value={form.endDate}
                    onChange={(e) => {
                      setEndDateTouched(true);
                      update({ endDate: e.target.value });
                    }}
                    className={inputClass}
                  />
                  <p className="text-[10.5px] text-slate-500 mt-1">Auto-filled from the {durationDays}-day itinerary</p>
                </div>
                <div>
                  <label htmlFor="bk-departure" className={labelClass}>
                    <Clock className="w-3.5 h-3.5 text-orange-500" /> Departure time
                  </label>
                  <input id="bk-departure" type="time" value={form.departureTime} onChange={(e) => update({ departureTime: e.target.value })} className={inputClass} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bk-pickup" className={labelClass}>
                    <MapPin className="w-3.5 h-3.5 text-orange-500" /> Pickup point
                  </label>
                  <input id="bk-pickup" type="text" maxLength={200} placeholder="Airport, station or hotel" value={form.pickupPoint} onChange={(e) => update({ pickupPoint: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="bk-drop" className={labelClass}>
                    <MapPin className="w-3.5 h-3.5 text-orange-500" /> Drop point
                  </label>
                  <input id="bk-drop" type="text" maxLength={200} placeholder="Airport, station or hotel" value={form.dropPoint} onChange={(e) => update({ dropPoint: e.target.value })} className={inputClass} />
                </div>
              </div>

              <div className="space-y-2">
                <p className={labelClass}>
                  <Users className="w-3.5 h-3.5 text-orange-500" /> Travelers
                </p>
                <Counter label="Adults" hint="Age 12+" value={form.adults} min={1} max={MAX_TRAVELERS - form.children} onChange={(n) => update({ adults: n })} />
                <Counter label="Children" hint="Age 2–11" value={form.children} min={0} max={MAX_TRAVELERS - form.adults} onChange={(n) => update({ children: n })} />
              </div>
            </div>
          )}

          {/* Step 2: traveler info */}
          {step === 2 && (
            <div className="space-y-3">
              <div>
                <label htmlFor="bk-name" className={labelClass}>
                  <User className="w-3.5 h-3.5 text-orange-500" /> Full name (lead traveler)
                </label>
                <input id="bk-name" type="text" autoComplete="name" maxLength={100} value={form.contactName} onChange={(e) => update({ contactName: e.target.value })} className={inputClass} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bk-email" className={labelClass}>
                    <Mail className="w-3.5 h-3.5 text-orange-500" /> Email
                  </label>
                  <input id="bk-email" type="email" autoComplete="email" value={form.contactEmail} onChange={(e) => update({ contactEmail: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label htmlFor="bk-phone" className={labelClass}>
                    <Phone className="w-3.5 h-3.5 text-orange-500" /> Phone
                  </label>
                  <input id="bk-phone" type="tel" autoComplete="tel" placeholder="+91 98765 43210" value={form.contactPhone} onChange={(e) => update({ contactPhone: e.target.value })} className={inputClass} />
                </div>
              </div>
              <div>
                <label htmlFor="bk-emergency" className={labelClass}>
                  <Phone className="w-3.5 h-3.5 text-orange-500" /> Emergency contact <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input id="bk-emergency" type="text" maxLength={120} placeholder="Name and phone" value={form.emergencyContact} onChange={(e) => update({ emergencyContact: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label htmlFor="bk-requests" className={labelClass}>
                  Special requests <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <textarea
                  id="bk-requests"
                  rows={3}
                  maxLength={1000}
                  placeholder="Dietary needs, room preferences, accessibility…"
                  value={form.specialRequests}
                  onChange={(e) => update({ specialRequests: e.target.value })}
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>
          )}

          {/* Step 3: review */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-sm">
                {[
                  ['Start', `${formatBookingDate(form.startDate)} · ${formatBookingTime(form.arrivalTime)}`],
                  ['End', `${formatBookingDate(form.endDate)} · ${formatBookingTime(form.departureTime)}`],
                  ['Pickup → Drop', `${form.pickupPoint} → ${form.dropPoint}`],
                  ['Travelers', `${form.adults} adult${form.adults > 1 ? 's' : ''}${form.children ? `, ${form.children} child${form.children > 1 ? 'ren' : ''}` : ''}`],
                  ['Lead traveler', `${form.contactName} · ${form.contactPhone}`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-3.5 py-2.5">
                    <span className="text-slate-500 shrink-0">{k}</span>
                    <span className="text-slate-900 font-semibold text-right break-words min-w-0">{v}</span>
                  </div>
                ))}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>
                    {price.currencySymbol}
                    {price.pricePerPerson.toLocaleString('en-IN')} × {price.travelers} traveler{price.travelers > 1 ? 's' : ''}
                  </span>
                  <span>
                    {price.currencySymbol}
                    {price.subtotal.toLocaleString('en-IN')}
                  </span>
                </div>
                {international && (
                  <div className="flex justify-between text-slate-500 text-xs">
                    <span>Converted at $1 = ₹{price.fxRate}</span>
                    <span>{formatInr(price.totalInr)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-slate-200 text-slate-900">
                  <span className="font-bold">Total payable</span>
                  <span className="text-lg font-black">{formatInr(price.totalInr)}</span>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setError(null);
                    setAcceptedTerms(e.target.checked);
                  }}
                  className="mt-0.5 accent-orange-500 w-4 h-4 cursor-pointer"
                />
                <span>
                  I confirm the details are correct and agree to TripDM&apos;s{' '}
                  <a href="/policies/conditions-of-use" target="_blank" rel="noreferrer" className="text-orange-600 font-semibold underline">
                    Conditions of Use
                  </a>{' '}
                  and the agency&apos;s cancellation policy.
                </span>
              </label>

              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Secure payment powered by Razorpay. UPI, cards, netbanking & wallets accepted.
              </p>
            </div>
          )}

          {/* Success */}
          {step === 'success' && (
            <div className="text-center py-4 space-y-3">
              <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7 text-emerald-600" />
              </div>
              <h4 className="text-lg font-extrabold text-slate-900">Booking confirmed!</h4>
              <p className="text-sm text-slate-600">
                Your trip <span className="font-semibold text-slate-900">{listing.title}</span> is booked from{' '}
                {formatBookingDate(form.startDate)} to {formatBookingDate(form.endDate)}.
              </p>
              <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-md px-3 py-1.5">
                <span className="text-xs text-slate-500">Reference</span>
                <span className="text-sm font-mono font-bold text-slate-900">{confirmedRef}</span>
              </div>
              <p className="text-xs text-slate-500">A confirmation email is on its way. The agency will contact you with trip details.</p>
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 rounded-md px-3 py-2.5 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 bg-white flex items-center justify-between gap-3 shrink-0">
          {step === 'success' ? (
            <>
              <button type="button" onClick={onClose} className={secondaryBtn}>
                Close
              </button>
              {onViewBookings && (
                <button type="button" onClick={onViewBookings} className={primaryBtn}>
                  View My Bookings <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </>
          ) : (
            <>
              <div className="min-w-0">
                <p className="text-[10.5px] text-slate-500 leading-none">Total</p>
                <p className="text-base sm:text-lg font-black text-slate-900 leading-tight">{formatInr(price.totalInr)}</p>
              </div>
              <div className="flex items-center gap-2">
                {step !== 1 && (
                  <button type="button" onClick={goBack} disabled={isProcessing} className={secondaryBtn}>
                    <ArrowLeft className="w-4 h-4" /> <span className="hidden sm:inline">Back</span>
                  </button>
                )}
                {step === 3 ? (
                  <button type="button" onClick={handlePay} disabled={isProcessing} className={primaryBtn}>
                    {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    Pay {formatInr(price.totalInr)}
                  </button>
                ) : (
                  <button type="button" onClick={goNext} className={primaryBtn}>
                    Continue <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
