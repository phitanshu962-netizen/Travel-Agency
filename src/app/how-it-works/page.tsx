import { Metadata } from 'next';
import { Suspense } from 'react';
import HomeClient from '../HomeClient';
import PageLoader from '@/components/PageLoader';
import { fetchApprovedListingsSSR } from '@/lib/firestoreQueries';

export const revalidate = 600;

export const metadata: Metadata = {
  title: "How It Works | TripDM - Book Directly with Verified Travel Agents",
  description: "Learn how TripDM connects you with multiple verified travel agents in 3 simple steps. Search destinations, compare options, chat directly, and book with zero commission.",
  alternates: {
    canonical: 'https://tripdm.com/how-it-works',
  },
  openGraph: {
    title: "How It Works | TripDM - Book Directly with Verified Travel Agents",
    description: "Learn how TripDM connects you with multiple verified travel agents in 3 simple steps. Search destinations, compare options, chat directly, and book with zero commission.",
    url: 'https://tripdm.com/how-it-works',
    siteName: 'TripDM',
    type: 'website',
  },
};

export default async function HowItWorksPage() {
  const { listings, agencies } = await fetchApprovedListingsSSR({
    limit: 48,
    includeAgencies: true,
    revalidateSeconds: 600,
  });

  return (
    <>
      <section className="sr-only">
        <h1>How TripDM Works: Book Directly with Verified Travel Agents</h1>
        <p>
          Learn how TripDM connects travelers with multiple verified travel agents in 3 simple steps.
          First, search your destination and compare curated packages. Second, chat directly with verified
          travel agencies to customize your itinerary. Third, finalize and book directly with the agency
          with zero middleman commission.
        </p>
      </section>
      <Suspense fallback={<PageLoader text="Loading..." />}>
        <HomeClient
          initialListings={listings}
          initialAgencies={agencies}
          defaultSection="how-it-works"
          routeMode="user"
        />
      </Suspense>
    </>
  );
}
