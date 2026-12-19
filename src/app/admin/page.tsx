import { Metadata } from 'next';
import { Suspense } from 'react';
import HomeClient from '../HomeClient';
import PageLoader from '@/components/PageLoader';

export const metadata: Metadata = {
  title: 'Admin Portal | TripDM',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminPage() {
  return (
    <Suspense fallback={<PageLoader text="Loading admin portal..." />}>
      <HomeClient
        initialListings={[]}
        routeMode="admin"
      />
    </Suspense>
  );
}
