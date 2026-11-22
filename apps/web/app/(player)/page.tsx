import Link from 'next/link';
import React from 'react';

export default function PlayerHomePage(): React.JSX.Element {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 text-center">
      <div className="max-w-2xl space-y-6">
        <div className="inline-block rounded-full bg-green-100 px-4 py-1 text-sm font-semibold text-green-800">
          TurfHub India 🇮🇳
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight text-neutral-900 sm:text-6xl">
          Book Your Turf. Play Your Game.
        </h1>
        <p className="text-lg text-neutral-600">
          Find and instantly book sports turfs across India for Box Cricket, Football, Badminton,
          Tennis, and Pickleball.
        </p>

        <div className="flex flex-wrap justify-center gap-4 pt-4">
          <Link
            href="/owner"
            className="rounded-lg bg-green-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-green-700"
          >
            Turf Owner Portal
          </Link>
          <Link
            href="/admin"
            className="rounded-lg border border-neutral-300 bg-white px-5 py-3 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50"
          >
            Super Admin Console
          </Link>
        </div>
      </div>
    </main>
  );
}
