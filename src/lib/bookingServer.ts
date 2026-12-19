import crypto from 'crypto';
import Razorpay from 'razorpay';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { initializeFirebase } from '@/lib/auth';
import { formatBookingDate, formatBookingTime, formatInr } from '@/lib/bookings';

export function getAdminDb() {
  initializeFirebase();
  return getFirestore();
}

export function getRazorpayClient() {
  const key_id = process.env.RAZORPAY_KEY_ID || '';
  const key_secret = process.env.RAZORPAY_KEY_SECRET || '';
  if (!key_id || !key_secret) {
    throw new Error('Razorpay is not configured on the server (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET).');
  }
  return { client: new Razorpay({ key_id, key_secret }), keyId: key_id };
}

export function isValidRazorpaySignature(orderId: string, paymentId: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET || '';
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function getUserRole(uid: string): Promise<string | null> {
  const snap = await getAdminDb().collection('users').doc(uid).get();
  return snap.exists ? (snap.data()?.role as string) || null : null;
}

/**
 * Idempotently mark a booking as paid + confirmed.
 * Called from both the client-side verify route and the Razorpay webhook.
 * Returns the booking data, and whether this call was the one that confirmed it.
 */
export async function markBookingPaid(params: {
  bookingId: string;
  orderId: string;
  paymentId: string;
  source: 'verify' | 'webhook';
}): Promise<{ booking: any; newlyConfirmed: boolean } | null> {
  const db = getAdminDb();
  const ref = db.collection('bookings').doc(params.bookingId);

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const data = snap.data() as any;
    if (data.razorpay_order_id !== params.orderId) {
      throw new Error('Order does not match this booking');
    }
    if (data.paymentStatus === 'paid') {
      return { booking: { id: snap.id, ...data }, newlyConfirmed: false };
    }
    const updates = {
      status: 'confirmed',
      paymentStatus: 'paid',
      razorpay_payment_id: params.paymentId,
      paidAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      paymentConfirmedVia: params.source,
      statusHistory: FieldValue.arrayUnion({
        status: 'confirmed',
        by: 'system',
        note: `Payment received (${params.source})`,
        at: Date.now(),
      }),
    };
    tx.update(ref, updates);
    return { booking: { id: snap.id, ...data, status: 'confirmed', paymentStatus: 'paid', razorpay_payment_id: params.paymentId }, newlyConfirmed: true };
  });

  if (result?.newlyConfirmed) {
    // Ledger entry alongside subscription transactions, so admin revenue reports see it.
    await db.collection('transactions').add({
      type: 'package-booking',
      bookingId: params.bookingId,
      bookingReference: result.booking.bookingReference,
      agencyId: result.booking.agencyId,
      agencyName: result.booking.agencyName || '',
      userId: result.booking.userId,
      description: `Booking ${result.booking.bookingReference} — ${result.booking.listingTitle}`,
      amountPaid: result.booking.totalInr,
      razorpay_order_id: params.orderId,
      razorpay_payment_id: params.paymentId,
      status: 'success',
      timestamp: Date.now(),
    }).catch((e) => console.error('[Bookings] Failed to write transaction ledger:', e));

    sendBookingConfirmationEmails(result.booking).catch((e) =>
      console.warn('[Bookings] Email dispatch failed:', e?.message || e)
    );
  }

  return result;
}

async function sendEmail(to: string, subject: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !to) return;
  const from = process.env.RESEND_FROM_EMAIL?.trim() || 'TripDM <support@tripdm.com>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  if (!res.ok) {
    console.warn(`[Bookings] Resend responded ${res.status} for ${subject}`);
  }
}

function escapeHtml(s: any) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function bookingSummaryHtml(b: any) {
  const rows: [string, string][] = [
    ['Booking reference', b.bookingReference],
    ['Package', b.listingTitle],
    ['Agency', b.agencyName],
    ['Start', `${formatBookingDate(b.startDate)} · arrival ${formatBookingTime(b.arrivalTime)}`],
    ['End', `${formatBookingDate(b.endDate)} · departure ${formatBookingTime(b.departureTime)}`],
    ['Pickup / Drop', `${b.pickupPoint} → ${b.dropPoint}`],
    ['Travelers', `${b.adults} adult(s)${b.children ? `, ${b.children} child(ren)` : ''}`],
    ['Amount paid', formatInr(b.totalInr)],
    ['Traveler', `${b.userName} · ${b.userPhone} · ${b.userEmail}`],
  ];
  return `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">${rows
    .map(([k, v]) => `<tr><td style="padding:6px 12px;color:#64748b">${escapeHtml(k)}</td><td style="padding:6px 12px;color:#0f172a;font-weight:600">${escapeHtml(v)}</td></tr>`)
    .join('')}</table>`;
}

async function sendBookingConfirmationEmails(b: any) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://tripdm.com';
  const summary = bookingSummaryHtml(b);

  await sendEmail(
    b.userEmail,
    `Booking confirmed: ${b.listingTitle} (${b.bookingReference})`,
    `<h2 style="font-family:Arial,sans-serif">Your trip is booked 🎉</h2><p style="font-family:Arial,sans-serif">Thanks for booking on TripDM. ${escapeHtml(b.agencyName)} will be in touch about the details.</p>${summary}<p style="font-family:Arial,sans-serif"><a href="${appUrl}/?section=bookings">View my bookings</a></p>`
  );

  const agencySnap = await getAdminDb().collection('users').doc(b.agencyId).get();
  const agencyEmail = agencySnap.exists ? agencySnap.data()?.email : null;
  if (agencyEmail) {
    await sendEmail(
      agencyEmail,
      `New booking: ${b.listingTitle} (${b.bookingReference})`,
      `<h2 style="font-family:Arial,sans-serif">You have a new paid booking</h2>${summary}<p style="font-family:Arial,sans-serif"><a href="${appUrl}/agencytripdm">Open your agency dashboard</a></p>`
    );
  }
}
