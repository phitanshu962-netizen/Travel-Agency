'use client';

import React, { useMemo, useState } from 'react';
import { Search, CalendarCheck, IndianRupee, Clock3, CheckCircle2 } from 'lucide-react';
import BookingCard, { BookingViewer } from './BookingCard';
import { BookingStatus, formatInr, toDate, toISODate } from '@/lib/bookings';

interface BookingsPanelProps {
  bookings: any[];
  viewer: BookingViewer;
  loading?: boolean;
  onChat?: (booking: any) => void;
  onStatusChange?: (booking: any, status: BookingStatus) => Promise<void> | void;
  emptyTitle?: string;
  emptyText?: string;
  emptyAction?: React.ReactNode;
}

const FILTERS: { id: 'all' | 'upcoming' | BookingStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'pending_payment', label: 'Awaiting Payment' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
];

export function sortBookingsNewestFirst(list: any[]) {
  return [...list].sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
}

export default function BookingsPanel({
  bookings,
  viewer,
  loading,
  onChat,
  onStatusChange,
  emptyTitle = 'No bookings yet',
  emptyText = 'Bookings will appear here as soon as they are made.',
  emptyAction,
}: BookingsPanelProps) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [query, setQuery] = useState('');

  const today = toISODate(new Date());
  const now = new Date();

  const stats = useMemo(() => {
    const paid = bookings.filter((b) => b.paymentStatus === 'paid');
    const thisMonth = paid.filter((b) => {
      const d = toDate(b.paidAt) || toDate(b.createdAt);
      return d && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    });
    return {
      total: bookings.filter((b) => b.status !== 'pending_payment' && b.status !== 'payment_failed').length,
      upcoming: bookings.filter((b) => b.status === 'confirmed' && (b.startDate || '') >= today).length,
      revenue: paid.filter((b) => b.status !== 'cancelled').reduce((sum, b) => sum + (Number(b.totalInr) || 0), 0),
      monthRevenue: thisMonth.filter((b) => b.status !== 'cancelled').reduce((sum, b) => sum + (Number(b.totalInr) || 0), 0),
    };
  }, [bookings]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortBookingsNewestFirst(bookings).filter((b) => {
      if (filter === 'upcoming' && !(b.status === 'confirmed' && (b.startDate || '') >= today)) return false;
      if (filter !== 'all' && filter !== 'upcoming' && b.status !== filter) return false;
      if (!q) return true;
      return [b.bookingReference, b.listingTitle, b.userName, b.userEmail, b.userPhone, b.agencyName, b.destination]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [bookings, filter, query, today]);

  const statCards = [
    { label: 'Bookings', value: String(stats.total), icon: CalendarCheck },
    { label: 'Upcoming trips', value: String(stats.upcoming), icon: Clock3 },
    { label: viewer === 'user' ? 'Total paid' : 'Revenue (paid)', value: formatInr(stats.revenue), icon: IndianRupee },
    { label: 'This month', value: formatInr(stats.monthRevenue), icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-orange-50 border border-orange-100 flex items-center justify-center shrink-0">
              <Icon className="w-4 h-4 text-orange-500" />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-black text-slate-900 leading-tight truncate">{value}</p>
              <p className="text-[11px] text-slate-500">{label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mb-1">
          {FILTERS.filter((f) => !(viewer === 'agency' && f.id === 'pending_payment')).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap border transition-all cursor-pointer ${
                filter === f.id
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-400/50 shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={viewer === 'user' ? 'Search package or reference' : 'Search reference, traveler, package'}
            className="w-full bg-white border border-slate-200 focus:border-orange-400 focus:ring-2 focus:ring-orange-100 rounded-md pl-8 pr-3 py-2 text-xs text-slate-900 outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center">
          <div className="w-12 h-12 rounded-full bg-orange-50 border border-orange-100 flex items-center justify-center mx-auto mb-3">
            <CalendarCheck className="w-5 h-5 text-orange-500" />
          </div>
          <p className="text-sm font-bold text-slate-900">{bookings.length === 0 ? emptyTitle : 'No bookings match'}</p>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {bookings.length === 0 ? emptyText : 'Try a different filter or search.'}
          </p>
          {bookings.length === 0 && emptyAction && <div className="mt-4 flex justify-center">{emptyAction}</div>}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((b) => (
            <BookingCard key={b.id} booking={b} viewer={viewer} onChat={onChat} onStatusChange={onStatusChange} />
          ))}
        </div>
      )}
    </div>
  );
}
