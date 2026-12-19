'use client';

import { getAuthInstance } from '@/lib/firebase';
import type { BookingStatus } from '@/lib/bookings';

/** Change a booking's status through the server (Firestore rules block client writes). */
export async function updateBookingStatus(bookingId: string, status: BookingStatus, note?: string) {
  const authUser = getAuthInstance()?.currentUser;
  if (!authUser) throw new Error('Please log in again.');
  const token = await authUser.getIdToken();
  const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ status, note }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || 'Could not update booking.');
  return data;
}
