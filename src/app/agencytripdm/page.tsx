import { Metadata } from 'next';
import { Suspense } from 'react';
import HomeClient from '../HomeClient';
import PageLoader from '@/components/PageLoader';
import { fetchApprovedListingsSSR } from '@/lib/firestoreQueries';

export const metadata: Metadata = {
  title: 'Agency Portal | TripDM',
  robots: {
    index: false,
    follow: false,
  },
};

export const revalidate = 300;

export default async function AgencyPage() {
  const { listings } = await fetchApprovedListingsSSR({
    limit: 48,
    includeAgencies: false,
    revalidateSeconds: 300,
  });

  return (
    <Suspense fallback={<PageLoader text="Loading agency portal..." />}>
      <HomeClient
        initialListings={listings}
        routeMode="agency"
      />
    </Suspense>
  );
}
