import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { authenticateRequest, initializeFirebase } from '@/lib/auth';
import { getAdminDb, getUserRole } from '@/lib/bookingServer';
import { BookingStatus, canChangeBookingStatus } from '@/lib/bookings';

export const dynamic = 'force-dynamic';

const ALLOWED: BookingStatus[] = ['confirmed', 'completed', 'cancelled', 'pending_payment', 'payment_failed'];

/**
 * Change a booking's status.
 *  - agency: complete or cancel its own bookings
 *  - admin:  any status on any booking
 *  - traveler: cancel own unpaid booking
 */
export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    initializeFirebase();
    const authUser = await authenticateRequest(req);
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    const { status, note } = await req.json();
    if (!ALLOWED.includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    const db = getAdminDb();
    const ref = db.collection('bookings').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }
    const booking = snap.data() as any;

    const role = await getUserRole(authUser.uid);
    let actingAs: 'user' | 'agency' | 'admin';
    if (role === 'admin') actingAs = 'admin';
    else if (role === 'agency' && booking.agencyId === authUser.uid) actingAs = 'agency';
    else if (booking.userId === authUser.uid) actingAs = 'user';
    else return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    if (!canChangeBookingStatus(actingAs, booking.status, status)) {
      return NextResponse.json(
        { error: `You cannot change this booking from "${booking.status}" to "${status}".` },
        { status: 400 }
      );
    }

    const updates: Record<string, any> = {
      status,
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status,
        by: authUser.uid,
        role: actingAs,
        note: String(note || '').slice(0, 300),
        at: Date.now(),
      }),
    };
    if (status === 'cancelled') {
      updates.cancelledBy = actingAs;
      updates.cancelledAt = FieldValue.serverTimestamp();
      // A paid booking that gets cancelled must be refunded manually from the Razorpay dashboard.
      if (booking.paymentStatus === 'paid') updates.refundDue = true;
    }
    if (status === 'completed') updates.completedAt = FieldValue.serverTimestamp();

    await ref.update(updates);
    return NextResponse.json({ success: true, status });
  } catch (error: any) {
    console.error('[Bookings] status update failed:', error);
    return NextResponse.json({ error: error?.message || 'Could not update booking' }, { status: 500 });
  }
}
