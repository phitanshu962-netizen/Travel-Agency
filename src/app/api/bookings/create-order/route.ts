import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { authenticateRequest, initializeFirebase } from '@/lib/auth';
import { getAdminDb, getRazorpayClient } from '@/lib/bookingServer';
import {
  BookingInput,
  computeBookingPrice,
  generateBookingReference,
  getPackageDurationDays,
  toISODate,
  validateBookingInput,
} from '@/lib/bookings';

export const dynamic = 'force-dynamic';

const clip = (v: any, max: number) => String(v ?? '').trim().slice(0, max);

/**
 * Creates a pending booking + a Razorpay order for a package.
 * The amount is always computed here from the listing in Firestore —
 * the client never tells us what to charge.
 */
export async function POST(req: Request) {
  try {
    initializeFirebase();
    const authUser = await authenticateRequest(req);
    if (!authUser) {
      return NextResponse.json({ error: 'Please log in to book this package.' }, { status: 401 });
    }

    const body = (await req.json()) as Partial<BookingInput> & { clientToday?: string };

    // Allow the traveler's local "today" (timezone) but never more than a day off the server's.
    const serverToday = toISODate(new Date());
    const yesterday = toISODate(new Date(Date.now() - 86400000));
    const today = body.clientToday && body.clientToday >= yesterday && body.clientToday <= serverToday
      ? body.clientToday
      : yesterday;

    const validationError = validateBookingInput(body, today);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const db = getAdminDb();

    const [listingSnap, userSnap, configSnap] = await Promise.all([
      db.collection('listings').doc(String(body.listingId)).get(),
      db.collection('users').doc(authUser.uid).get(),
      db.collection('admin').doc('config').get(),
    ]);

    if (!listingSnap.exists) {
      return NextResponse.json({ error: 'This package is no longer available.' }, { status: 404 });
    }
    const listing = listingSnap.data() as any;
    if (listing.approved === false || listing.status === 'rejected' || listing.isActive === false) {
      return NextResponse.json({ error: 'This package is not open for booking.' }, { status: 400 });
    }

    const userData = userSnap.exists ? (userSnap.data() as any) : {};
    if (userData.role === 'agency' || userData.role === 'admin') {
      return NextResponse.json({ error: 'Please use a traveler account to book packages.' }, { status: 403 });
    }

    const agencyId = listing.agencyId || listing.userId;
    if (!agencyId) {
      return NextResponse.json({ error: 'This package has no agency attached.' }, { status: 400 });
    }

    const adults = Math.floor(Number(body.adults));
    const children = Math.floor(Number(body.children) || 0);
    const travelers = adults + children;
    const config = configSnap.exists ? (configSnap.data() as any) : {};
    const price = computeBookingPrice(listing, travelers, { usdToInrRate: Number(config?.usdToInrRate) || undefined });

    if (price.pricePerPerson <= 0 || price.totalInr < 1) {
      return NextResponse.json({ error: 'This package has no price set yet. Please inquire with the agency instead.' }, { status: 400 });
    }

    // Fetch the agency's public name for display (listing may hold a stale one).
    let agencyName = listing.agencyName || '';
    if (!agencyName) {
      const agencySnap = await db.collection('users').doc(agencyId).get();
      const a = agencySnap.exists ? (agencySnap.data() as any) : {};
      agencyName = a.companyName || a.agencyName || a.name || 'Travel Agency';
    }

    const bookingRef = db.collection('bookings').doc();
    const bookingReference = generateBookingReference();

    const { client, keyId } = getRazorpayClient();
    const order = await client.orders.create({
      amount: price.totalInr * 100, // paise
      currency: 'INR',
      receipt: bookingReference,
      notes: {
        type: 'package_booking',
        bookingId: bookingRef.id,
        bookingReference,
        listingId: String(body.listingId),
        userId: authUser.uid,
      },
    });

    const bookingDoc = {
      bookingReference,
      status: 'pending_payment',
      paymentStatus: 'created',

      userId: authUser.uid,
      userName: clip(body.contactName, 100),
      userEmail: clip(body.contactEmail, 200),
      userPhone: clip(body.contactPhone, 20),
      emergencyContact: clip(body.emergencyContact, 120),
      specialRequests: clip(body.specialRequests, 1000),

      listingId: String(body.listingId),
      listingTitle: listing.title || 'Travel Package',
      listingImage: (Array.isArray(listing.photos) && listing.photos[0]) || listing.imageUrl || listing.image || '',
      destination: listing.packageType === 'international' ? (listing.countryName || '') : (listing.stateName || ''),
      packageType: listing.packageType || 'domestic',
      durationDays: getPackageDurationDays(listing),

      agencyId,
      agencyName,

      startDate: body.startDate,
      arrivalTime: clip(body.arrivalTime, 5),
      endDate: body.endDate,
      departureTime: clip(body.departureTime, 5),
      pickupPoint: clip(body.pickupPoint, 200),
      dropPoint: clip(body.dropPoint, 200),

      adults,
      children,
      travelers,

      currency: price.currency,
      pricePerPerson: price.pricePerPerson,
      subtotal: price.subtotal,
      fxRate: price.fxRate,
      totalInr: price.totalInr,

      razorpay_order_id: order.id,
      razorpay_payment_id: null,

      statusHistory: [{ status: 'pending_payment', by: authUser.uid, note: 'Booking created', at: Date.now() }],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await bookingRef.set(bookingDoc);

    return NextResponse.json({
      bookingId: bookingRef.id,
      bookingReference,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId,
      totalInr: price.totalInr,
    });
  } catch (error: any) {
    console.error('[Bookings] create-order failed:', error);
    const message = error?.error?.description || error?.message || 'Could not start the booking. Please try again.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
