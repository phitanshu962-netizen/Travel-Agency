import { Metadata } from 'next';
import { Suspense } from 'react';
import HomeClient from '../HomeClient';
import PageLoader from '@/components/PageLoader';
import { fetchApprovedListingsSSR } from '@/lib/firestoreQueries';

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Verified Travel Agents | TripDM",
  description: "Discover and connect directly with multiple verified travel agents across India and worldwide. Chat, compare, customize, and book with no commission.",
  alternates: {
    canonical: 'https://tripdm.com/travel-agents',
  },
  openGraph: {
    title: "Verified Travel Agents | TripDM",
    description: "Discover and connect directly with multiple verified travel agents across India and worldwide. Chat, compare, customize, and book with no commission.",
    url: 'https://tripdm.com/travel-agents',
    siteName: 'TripDM',
    type: 'website',
  },
};

export default async function TravelAgentsPage() {
  const { listings, agencies } = await fetchApprovedListingsSSR({
    limit: 48,
    includeAgencies: true,
    agencyLimit: 200,
    revalidateSeconds: 300,
  });

  return (
    <>
      <section className="sr-only">
        <h1>Verified Travel Agents &amp; Tour Operators Directory</h1>
        <p>
          Discover and connect directly with verified travel agents across India and worldwide on TripDM.
          Compare multiple local and regional travel experts, chat directly to customize your itinerary,
          negotiate pricing, and book your holiday package with zero middleman commission.
        </p>
      </section>
      <Suspense fallback={<PageLoader text="Loading travel agents..." />}>
        <HomeClient
          initialListings={listings}
          initialAgencies={agencies}
          defaultSection="agents"
          routeMode="user"
        />
      </Suspense>
    </>
  );
}
