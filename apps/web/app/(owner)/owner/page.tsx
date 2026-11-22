import Link from 'next/link';
import React from 'react';

export default function OwnerDashboardPage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-neutral-100 p-8">
      <header className="mb-8 flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900">Turf Owner Dashboard</h1>
          <p className="text-sm text-neutral-500">
            Manage courts, view slot bookings, and track settlements.
          </p>
        </div>
        <Link href="/" className="text-sm font-medium text-green-600 hover:underline">
          &larr; Back to Player Site
        </Link>
      </header>

      <div className="grid gap-6 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-medium text-neutral-500">Today&apos;s Bookings</h2>
          <p className="mt-2 text-3xl font-bold text-neutral-900">0</p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-medium text-neutral-500">Gross Revenue (INR)</h2>
          <p className="mt-2 text-3xl font-bold text-neutral-900">₹0.00</p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-medium text-neutral-500">Net Settlement (97.5%)</h2>
          <p className="mt-2 text-3xl font-bold text-green-600">₹0.00</p>
        </div>
      </div>
    </div>
  );
}
