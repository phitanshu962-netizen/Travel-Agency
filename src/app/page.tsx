import { Metadata } from 'next';
import { Suspense } from 'react';
import HomeClient from './HomeClient';
import PageLoader from '@/components/PageLoader';
import { fetchApprovedListingsSSR } from '@/lib/firestoreQueries';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "TripDM: Direct Message. Better Travel.",
  description: "TripDM connects travelers directly with trusted travel agents through instant messaging. Browse top travel packages.",
  alternates: {
    canonical: 'https://tripdm.com',
  },
  openGraph: {
    title: "TripDM: Direct Message. Better Travel.",
    description: "TripDM connects travelers directly with trusted travel agents through instant messaging. Browse top travel packages.",
    url: 'https://tripdm.com',
    siteName: 'TripDM',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: "TripDM: Direct Message. Better Travel.",
    description: "TripDM connects travelers directly with trusted travel agents through instant messaging. Browse top travel packages.",
  },
};

export default async function HomePage() {
  const { listings, agencies } = await fetchApprovedListingsSSR({
    limit: 48,
    includeAgencies: true,
    revalidateSeconds: 300,
  });

  return (
    <Suspense fallback={<PageLoader text="Loading TripDM..." />}>
      <HomeClient
        initialListings={listings}
        initialAgencies={agencies}
        routeMode="user"
      />
    </Suspense>
  );
}
