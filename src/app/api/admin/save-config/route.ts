import { NextResponse } from 'next/server';
import { authenticateRequest, initializeFirebase } from '@/lib/auth';
import { getFirestore } from 'firebase-admin/firestore';

export const dynamic = 'force-dynamic';

// Only these keys may be written; prices and the booking FX rate must be positive numbers.
const NUMERIC_KEYS = ['starterPrice', 'premiumPrice', 'vipPrice', 'addonCreditPrice', 'usdToInrRate'] as const;

export async function POST(req: Request) {
  try {
    initializeFirebase();
    const db = getFirestore();

    // Pricing (incl. the USD→INR rate used to charge international bookings) is admin-only.
    const authUser = await authenticateRequest(req);
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userSnap = await db.collection('users').doc(authUser.uid).get();
    if (!userSnap.exists || userSnap.data()?.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const config: Record<string, number> = {};
    for (const key of NUMERIC_KEYS) {
      if (body[key] === undefined) continue;
      const n = Number(body[key]);
      if (!Number.isFinite(n) || n <= 0) {
        return NextResponse.json({ error: `${key} must be a positive number` }, { status: 400 });
      }
      config[key] = n;
    }

    // Use firebase-admin to save the config, bypassing client security rules
    await db.collection('admin').doc('config').set(config, { merge: true });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error saving admin config:', error);
    return NextResponse.json({ error: error.message || 'Something went wrong' }, { status: 500 });
  }
}
