import Link from 'next/link';
import React from 'react';

export default function AdminDashboardPage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col bg-neutral-900 p-8 text-white">
      <header className="mb-8 flex items-center justify-between border-b border-neutral-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold">TurfHub Super Admin</h1>
          <p className="text-sm text-neutral-400">
            Platform-wide analytics, tenant onboarding, and compliance.
          </p>
        </div>
        <Link href="/" className="text-sm font-medium text-green-400 hover:underline">
          &larr; Back to Player Site
        </Link>
      </header>

      <div className="grid gap-6 sm:grid-cols-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-800/50 p-6">
          <h2 className="text-sm font-medium text-neutral-400">Total Turfs</h2>
          <p className="mt-2 text-3xl font-bold">0</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-800/50 p-6">
          <h2 className="text-sm font-medium text-neutral-400">Total GMV (INR)</h2>
          <p className="mt-2 text-3xl font-bold">₹0.00</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-800/50 p-6">
          <h2 className="text-sm font-medium text-neutral-400">Platform Commission (2.5%)</h2>
          <p className="mt-2 text-3xl font-bold text-green-400">₹0.00</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-800/50 p-6">
          <h2 className="text-sm font-medium text-neutral-400">Pending KYC</h2>
          <p className="mt-2 text-3xl font-bold text-yellow-400">0</p>
        </div>
      </div>
    </div>
  );
}
