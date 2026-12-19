import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { authenticateRequest, initializeFirebase } from '@/lib/auth';
import { getAdminDb, isValidRazorpaySignature, markBookingPaid } from '@/lib/bookingServer';

export const dynamic = 'force-dynamic';

/**
 * Called by the browser after Razorpay Checkout succeeds (or fails).
 * Verifies the payment signature and confirms the booking.
 */
export async function POST(req: Request) {
  try {
    initializeFirebase();
    const authUser = await authenticateRequest(req);
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { bookingId, razorpay_order_id, razorpay_payment_id, razorpay_signature, failed, failureReason } =
      await req.json();

    if (!bookingId) {
      return NextResponse.json({ error: 'Booking id is required' }, { status: 400 });
    }

    const db = getAdminDb();
    const ref = db.collection('bookings').doc(String(bookingId));
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }
    const booking = snap.data() as any;
    if (booking.userId !== authUser.uid) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Checkout reported a failure: record it so the traveler can retry from My Bookings.
    if (failed) {
      if (booking.paymentStatus !== 'paid') {
        await ref.update({
          status: 'payment_failed',
          paymentStatus: 'failed',
          paymentFailureReason: String(failureReason || 'Payment failed').slice(0, 300),
          updatedAt: FieldValue.serverTimestamp(),
          statusHistory: FieldValue.arrayUnion({ status: 'payment_failed', by: authUser.uid, note: String(failureReason || '').slice(0, 200), at: Date.now() }),
        });
      }
      return NextResponse.json({ success: false, status: 'payment_failed' });
    }

    if (booking.razorpay_order_id !== razorpay_order_id) {
      return NextResponse.json({ error: 'Order does not match this booking' }, { status: 400 });
    }

    if (!isValidRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
      return NextResponse.json({ error: 'Payment verification failed' }, { status: 400 });
    }

    const result = await markBookingPaid({
      bookingId: String(bookingId),
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      source: 'verify',
    });

    return NextResponse.json({
      success: true,
      status: 'confirmed',
      bookingReference: result?.booking?.bookingReference || booking.bookingReference,
    });
  } catch (error: any) {
    console.error('[Bookings] verify failed:', error);
    return NextResponse.json({ error: error?.message || 'Verification failed' }, { status: 500 });
  }
}
