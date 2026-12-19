'use client';

import React, { useState } from 'react';
import {
  CalendarDays,
  MapPin,
  Users,
  Phone,
  Mail,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Building2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  User,
} from 'lucide-react';
import {
  BookingStatus,
  canChangeBookingStatus,
  formatBookingDate,
  formatBookingTime,
  formatInr,
  getBookingStatusMeta,
  toDate,
} from '@/lib/bookings';

export type BookingViewer = 'user' | 'agency' | 'admin';

interface BookingCardProps {
  booking: any;
  viewer: BookingViewer;
  onChat?: (booking: any) => void;
  onStatusChange?: (booking: any, status: BookingStatus) => Promise<void> | void;
}

const ADMIN_STATUSES: BookingStatus[] = ['pending_payment', 'confirmed', 'completed', 'cancelled', 'payment_failed'];

export default function BookingCard({ booking, viewer, onChat, onStatusChange }: BookingCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState<BookingStatus | null>(null);

  const meta = getBookingStatusMeta(booking.status);
  const created = toDate(booking.createdAt);
  const travelersLabel = `${booking.adults ?? booking.travelers ?? 1} adult${(booking.adults ?? 1) > 1 ? 's' : ''}${
    booking.children ? `, ${booking.children} child${booking.children > 1 ? 'ren' : ''}` : ''
  }`;
  const isLegacy = !booking.startDate && !!booking.travelDate; // created by the old, unpaid booking form
  const amount = booking.totalInr ?? booking.totalAmount ?? 0;
  const can = (to: BookingStatus) => canChangeBookingStatus(viewer, booking.status, to);

  const run = async (to: BookingStatus, confirmText: string) => {
    if (!onStatusChange) return;
    if (!window.confirm(confirmText)) return;
    setBusy(to);
    try {
      await onStatusChange(booking, to);
    } catch (e: any) {
      alert(e?.message || 'Could not update booking.');
    } finally {
      setBusy(null);
    }
  };

  const actionBtn =
    'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs hover:shadow-md transition-shadow overflow-hidden">
      <div className="p-4 flex gap-3.5">
        {booking.listingImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={booking.listingImage} alt="" className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg object-cover shrink-0" />
        ) : (
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-lg bg-gradient-to-br from-amber-100 to-orange-100 flex items-center justify-center shrink-0">
            <CalendarDays className="w-7 h-7 text-orange-500" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-sm sm:text-base font-bold text-slate-900 line-clamp-1">{booking.listingTitle || 'Travel Package'}</h4>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span className="font-mono font-semibold text-slate-700">{booking.bookingReference}</span>
                {viewer !== 'agency' && booking.agencyName && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1"><Building2 className="w-3 h-3" />{booking.agencyName}</span>
                  </>
                )}
                {viewer !== 'user' && booking.userName && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1"><User className="w-3 h-3" />{booking.userName}</span>
                  </>
                )}
              </p>
            </div>
            <span className={`shrink-0 text-[10.5px] font-bold px-2 py-0.5 rounded-md border ${meta.badgeClass}`}>{meta.label}</span>
          </div>

          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-xs text-slate-600">
            <span className="flex items-center gap-1.5 min-w-0">
              <CalendarDays className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <span className="truncate">
                {isLegacy
                  ? formatBookingDate(String(booking.travelDate).slice(0, 10))
                  : `${formatBookingDate(booking.startDate)} → ${formatBookingDate(booking.endDate)}`}
              </span>
            </span>
            <span className="flex items-center gap-1.5 min-w-0">
              <Users className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <span className="truncate">{travelersLabel}</span>
            </span>
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="font-bold text-slate-900">{formatInr(amount)}</span>
              <span className={booking.paymentStatus === 'paid' ? 'text-emerald-600 font-semibold' : 'text-slate-400'}>
                {booking.paymentStatus === 'paid' ? 'Paid' : isLegacy ? 'Unpaid (legacy)' : 'Unpaid'}
              </span>
            </span>
          </div>

          {booking.refundDue && viewer !== 'user' && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-md px-2 py-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Cancelled after payment. Refund due from the Razorpay dashboard.
            </p>
          )}
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
            <p className="font-bold text-slate-900 text-[11px] uppercase tracking-wider">Trip</p>
            {!isLegacy && (
              <>
                <p className="text-slate-600">Arrival: <span className="font-semibold text-slate-900">{formatBookingDate(booking.startDate)}, {formatBookingTime(booking.arrivalTime)}</span></p>
                <p className="text-slate-600">Departure: <span className="font-semibold text-slate-900">{formatBookingDate(booking.endDate)}, {formatBookingTime(booking.departureTime)}</span></p>
                <p className="text-slate-600 flex items-start gap-1"><MapPin className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-px" /><span><span className="font-semibold text-slate-900">{booking.pickupPoint}</span> → <span className="font-semibold text-slate-900">{booking.dropPoint}</span></span></p>
              </>
            )}
            {booking.destination && <p className="text-slate-600">Destination: <span className="font-semibold text-slate-900">{booking.destination}</span></p>}
            {booking.specialRequests && <p className="text-slate-600">Requests: <span className="text-slate-900">{booking.specialRequests}</span></p>}
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
            <p className="font-bold text-slate-900 text-[11px] uppercase tracking-wider">{viewer === 'user' ? 'Payment' : 'Traveler & Payment'}</p>
            {viewer !== 'user' && (
              <>
                <p className="text-slate-600 flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-orange-500" /><a href={`tel:${booking.userPhone}`} className="font-semibold text-slate-900 hover:underline">{booking.userPhone}</a></p>
                <p className="text-slate-600 flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-orange-500" /><a href={`mailto:${booking.userEmail}`} className="font-semibold text-slate-900 hover:underline break-all">{booking.userEmail}</a></p>
                {booking.emergencyContact && <p className="text-slate-600">Emergency: <span className="text-slate-900">{booking.emergencyContact}</span></p>}
              </>
            )}
            {booking.pricePerPerson != null && (
              <p className="text-slate-600">
                {booking.currency === 'USD' ? '$' : '₹'}{Number(booking.pricePerPerson).toLocaleString('en-IN')} × {booking.travelers}
                {booking.currency === 'USD' ? ` @ ₹${booking.fxRate}/$` : ''} = <span className="font-semibold text-slate-900">{formatInr(amount)}</span>
              </p>
            )}
            {booking.razorpay_payment_id && <p className="text-slate-600">Payment ID: <span className="font-mono text-slate-900 break-all">{booking.razorpay_payment_id}</span></p>}
            {created && <p className="text-slate-600">Booked on: <span className="text-slate-900">{created.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></p>}
          </div>
        </div>
      )}

      <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          aria-expanded={expanded}
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {expanded ? 'Hide details' : 'View details'}
        </button>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          {onChat && viewer === 'user' && (
            <button
              type="button"
              onClick={() => onChat(booking)}
              className={`${actionBtn} bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white border border-amber-400/50 shadow-sm`}
            >
              <MessageCircle className="w-3.5 h-3.5" /> Inquire
            </button>
          )}

          {viewer !== 'admin' && onStatusChange && can('completed') && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => run('completed', 'Mark this trip as completed?')}
              className={`${actionBtn} bg-emerald-600 hover:bg-emerald-700 text-white`}
            >
              {busy === 'completed' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Mark completed
            </button>
          )}

          {viewer !== 'admin' && onStatusChange && can('cancelled') && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() =>
                run(
                  'cancelled',
                  booking.paymentStatus === 'paid'
                    ? 'Cancel this paid booking? The traveler will need a refund, which TripDM processes from the Razorpay dashboard.'
                    : 'Cancel this booking?'
                )
              }
              className={`${actionBtn} bg-white border border-red-200 text-red-600 hover:bg-red-50`}
            >
              {busy === 'cancelled' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />} Cancel
            </button>
          )}

          {viewer === 'admin' && onStatusChange && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              Status
              <select
                value={booking.status}
                disabled={!!busy}
                onChange={(e) => {
                  const to = e.target.value as BookingStatus;
                  if (to !== booking.status) run(to, `Change status to "${getBookingStatusMeta(to).label}"?`);
                }}
                className="border border-slate-200 rounded-md px-2 py-1.5 text-xs font-semibold text-slate-900 bg-white cursor-pointer"
              >
                {ADMIN_STATUSES.map((s) => (
                  <option key={s} value={s}>{getBookingStatusMeta(s).label}</option>
                ))}
              </select>
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
