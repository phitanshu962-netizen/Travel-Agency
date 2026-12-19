import { Metadata } from 'next';
import { Suspense } from 'react';
import HomeClient from '../HomeClient';
import PageLoader from '@/components/PageLoader';
import { fetchApprovedListingsSSR } from '@/lib/firestoreQueries';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Explore Popular Destinations | TripDM",
  description: "Browse curated travel destinations, packages, and custom itineraries crafted by verified travel agents.",
  alternates: {
    canonical: 'https://tripdm.com/destinations',
  },
  openGraph: {
    title: "Explore Popular Destinations | TripDM",
    description: "Browse curated travel destinations, packages, and custom itineraries crafted by verified travel agents.",
    url: 'https://tripdm.com/destinations',
    siteName: 'TripDM',
    type: 'website',
  },
};

export default async function DestinationsPage() {
  const { listings } = await fetchApprovedListingsSSR({
    limit: 48,
    includeAgencies: false,
    agencyLimit: 100,
    revalidateSeconds: 300,
  });

  return (
    <>
      <section className="sr-only">
        <h1>Explore Popular Travel Destinations &amp; Tour Packages</h1>
        <p>
          Browse curated domestic and international travel destinations, holiday packages, and custom itineraries
          crafted by verified travel agents on TripDM. Compare trip options for Kashmir, Himachal Pradesh,
          Uttarakhand, Kerala, Goa, Rajasthan, Ladakh, Andaman, and more, and connect directly with local experts
          with zero middleman commission.
        </p>
      </section>
      <Suspense fallback={<PageLoader text="Loading destinations..." />}>
        <HomeClient initialListings={listings} defaultSection="destinations" routeMode="user" />
      </Suspense>
    </>
  );
}
