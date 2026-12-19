import { parseFirestoreDocument } from '@/lib/firestoreParser';

export const FIRESTORE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
  'travel-agent-management-29c27';

export const LISTING_CARD_FIELDS = [
  'title',
  'approved',
  'packageType',
  'stateName',
  'stateNames',
  'countryName',
  'city',
  'cost',
  'price',
  'itinerary',
  'photos',
  'placesCovered',
  'imageUrls',
  'imageUrl',
  'agencyId',
  'userId',
  'agencyName',
  'agencyLogo',
  'logoUrl',
  'rating',
  'reviewsCount',
  'reviews',
  'tourCategories',
  'experienceType',
  'hotelTypes',
  'mealPlan',
  'pickUpLocation',
  'dropLocation',
  'duration',
  'description',
  'createdAt',
  'featured',
] as const;

export const AGENCY_PUBLIC_FIELDS = [
  'companyName',
  'name',
  'displayName',
  'agencyName',
  'ownerName',
  'logoUrl',
  'agencyLogo',
  'avatarUrl',
  'role',
  'approved',
  'verified',
  'rating',
  'googleRating',
  'reviewCount',
  'reviewsCount',
  'googleReviewsCount',
  'experienceYears',
  'happyTravelersCount',
  'description',
  'agencyDescription',
  'bio',
  'specialties',
  'destinations',
  'tripTypes',
  'languages',
  'photos',
  'packageImages',
  'coverImage',
  'businessLocation',
  'officeAddress',
  'city',
  'state',
  'country',
  'pincode',
  'featured',
  'latitude',
  'longitude',
  'location',
] as const;

const GENERIC_AGENCY_NAMES = new Set([
  'admin',
  'travel agency',
  'verified agency',
  'verified travel agency',
  'unknown agency',
  'unknown',
]);

export function resolveAgencyRecord(u: any) {
  const company = (u.companyName || u.agencyName || '').trim();
  const personal = (u.name || u.displayName || '').trim();
  const isGeneric = (str: string) => GENERIC_AGENCY_NAMES.has(str.toLowerCase());
  const resolvedName =
    company && !isGeneric(company)
      ? company
      : personal && !isGeneric(personal)
      ? personal
      : company || personal || 'Travel Agency';

  return {
    ...u,
    name: resolvedName,
    companyName: u.companyName || resolvedName,
    agencyName: u.agencyName || resolvedName,
    ownerName: personal || u.ownerName,
  };
}

export interface FetchListingsOptions {
  limit?: number;
  includeAgencies?: boolean;
  agencyLimit?: number;
  revalidateSeconds?: number;
}

/**
 * Fetch approved listings (and public agency profiles) using Firestore REST `select`
 * projections so responses stay well under Next.js's 2 MB fetch-cache limit.
 */
export async function fetchApprovedListingsSSR({
  limit = 48,
  includeAgencies = true,
  agencyLimit = 200,
  revalidateSeconds = 300,
}: FetchListingsOptions = {}): Promise<{ listings: any[]; agencies: any[] }> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents:runQuery`;

    const listingsQuery = {
      structuredQuery: {
        select: {
          fields: LISTING_CARD_FIELDS.map((fieldPath) => ({ fieldPath })),
        },
        from: [{ collectionId: 'listings' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'approved' },
            op: 'EQUAL',
            value: { booleanValue: true },
          },
        },
        limit,
      },
    };

    const usersQuery = {
      structuredQuery: {
        select: {
          fields: AGENCY_PUBLIC_FIELDS.map((fieldPath) => ({ fieldPath })),
        },
        from: [{ collectionId: 'users' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'role' },
            op: 'EQUAL',
            value: { stringValue: 'agency' },
          },
        },
        limit: agencyLimit,
      },
    };

    const [listingsRes, usersRes] = await Promise.all([
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(listingsQuery),
        next: { revalidate: revalidateSeconds },
      }),
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(usersQuery),
        next: { revalidate: revalidateSeconds },
      }).catch(() => null),
    ]);

    if (!listingsRes.ok) {
      console.error('Error fetching listings from REST API:', await listingsRes.text());
      return { listings: [], agencies: [] };
    }

    const data = await listingsRes.json();

    const agencyMap: Record<string, any> = {};
    if (usersRes && usersRes.ok) {
      try {
        const usersData = await usersRes.json();
        if (Array.isArray(usersData)) {
          for (const item of usersData) {
            if (item.document) {
              const u = parseFirestoreDocument(item.document);
              if (u && u.id) {
                agencyMap[u.id] = u;
              }
            }
          }
        }
      } catch (err) {
        console.warn('Error parsing users for SSR listings:', err);
      }
    }

    const agencies = includeAgencies
      ? Object.values(agencyMap)
          .filter((u: any) => u.role === 'agency')
          .map(resolveAgencyRecord)
      : [];

    const listings = (Array.isArray(data) ? data : [])
      .filter((item: any) => item.document)
      .map((item: any) => {
        const parsed = parseFirestoreDocument(item.document);
        const agencyId = parsed.agencyId || parsed.userId;
        const ag = agencyId ? agencyMap[agencyId] : null;
        return {
          ...parsed,
          agencyName:
            parsed.agencyName || ag?.companyName || ag?.name || ag?.displayName || 'Travel Agency',
          agencyLogo:
            parsed.agencyLogo ||
            parsed.logoUrl ||
            ag?.logoUrl ||
            ag?.agencyLogo ||
            ag?.avatarUrl ||
            null,
          agencyData: parsed.agencyData || ag || null,
        };
      });

    return { listings, agencies };
  } catch (error) {
    console.error('Exception fetching listings:', error);
    return { listings: [], agencies: [] };
  }
}
