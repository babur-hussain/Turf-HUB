import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/Card';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Stepper } from '@/components/ui/Stepper';
import { MoneyText } from '@/components/common/MoneyText';
import { DateTimeText } from '@/components/common/DateTimeText';
import { CountdownTimer } from '@/components/common/CountdownTimer';
import { StatusBadge } from '@/components/common/StatusBadge';
import { SportIcon } from '@/components/common/SportIcon';
import { RatingStars } from '@/components/common/RatingStars';
import { StatCard } from '@/components/common/StatCard';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';

export const metadata = {
  title: 'Turf Host UI Component Showcase',
  robots: { index: false, follow: false },
};

export default function DevUiGalleryPage() {
  // Disallow in production builds
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }

  return (
    <div className="container mx-auto p-6 sm:p-10 space-y-12 max-w-5xl">
      <div className="border-b pb-4">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Dev', href: '/dev' },
            { label: 'Design System Gallery' },
          ]}
        />
        <h1 className="text-3xl font-extrabold tracking-tight mt-2">Design System Gallery</h1>
        <p className="text-muted-foreground text-sm">
          Living documentation of all Turf Host primitives, composite components, tokens and
          accessibility standards.
        </p>
      </div>

      {/* Brand Colors */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Brand Colors & Tokens</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-primary text-primary-foreground shadow">
            <p className="font-semibold text-sm">Primary</p>
            <p className="text-xs opacity-90">Forest Green (#15803d)</p>
          </div>
          <div className="p-4 rounded-lg bg-secondary text-secondary-foreground shadow border">
            <p className="font-semibold text-sm">Secondary</p>
            <p className="text-xs opacity-90">Warm Slate</p>
          </div>
          <div className="p-4 rounded-lg bg-accent text-accent-foreground shadow border">
            <p className="font-semibold text-sm">Accent</p>
            <p className="text-xs opacity-90">Warm Amber (#d97706)</p>
          </div>
          <div className="p-4 rounded-lg bg-destructive text-destructive-foreground shadow">
            <p className="font-semibold text-sm">Destructive</p>
            <p className="text-xs opacity-90">Crimson Red</p>
          </div>
        </div>
      </section>

      {/* Buttons */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Buttons</h2>
        <div className="flex flex-wrap gap-3">
          <Button variant="default">Primary Default</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="link">Link</Button>
          <Button isLoading>Loading State</Button>
          <Button disabled>Disabled</Button>
        </div>
      </section>

      {/* Money, Time and Status Badges */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Domain Formats & Badges</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">MoneyText (Integer Paise)</CardTitle>
              <CardDescription>Always formatted in ₹ INR without floating point</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex items-center justify-between">
                <span>Standard format:</span>
                <MoneyText amountPaise={120000} size="md" />
              </div>
              <div className="flex items-center justify-between">
                <span>With paise fraction:</span>
                <MoneyText amountPaise={125050} size="md" />
              </div>
              <div className="flex items-center justify-between">
                <span>Large total (1 Lakh):</span>
                <MoneyText amountPaise={10000000} size="lg" variant="success" />
              </div>
              <div className="flex items-center justify-between">
                <span>Hero price:</span>
                <MoneyText amountPaise={250000} size="xl" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Timers & Dates</CardTitle>
              <CardDescription>Server-offset countdowns and timezone displays</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <span>Countdown (10 mins):</span>
                <CountdownTimer expiresAt={new Date(Date.now() + 600000).toISOString()} />
              </div>
              <div className="flex items-center justify-between">
                <span>Urgent Countdown (&lt; 2 min):</span>
                <CountdownTimer expiresAt={new Date(Date.now() + 85000).toISOString()} />
              </div>
              <div className="flex items-center justify-between">
                <span>DateTimeText (IST):</span>
                <DateTimeText date={new Date().toISOString()} />
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Entity Status Badges</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <StatusBadge status="CONFIRMED" />
            <StatusBadge status="HOLD" />
            <StatusBadge status="PENDING" />
            <StatusBadge status="CAPTURED" />
            <StatusBadge status="CANCELLED" />
            <StatusBadge status="REFUNDED" />
            <StatusBadge status="EXPIRED" />
            <StatusBadge status="ACTIVE" />
            <StatusBadge status="SUSPENDED" />
          </CardContent>
        </Card>
      </section>

      {/* Sports Icons */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Sport Icons</h2>
        <div className="flex flex-wrap gap-4 p-4 border rounded-lg bg-card">
          {(['FOOTBALL', 'CRICKET', 'BADMINTON', 'TENNIS', 'BASKETBALL', 'SWIMMING'] as const).map(
            sport => (
              <div key={sport} className="flex flex-col items-center gap-1">
                <div className="p-3 rounded-full bg-primary/10 text-primary">
                  <SportIcon sport={sport} className="h-6 w-6" />
                </div>
                <span className="text-xs font-medium text-muted-foreground capitalize">
                  {sport.toLowerCase()}
                </span>
              </div>
            ),
          )}
        </div>
      </section>

      {/* Ratings & Stat Cards */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Stats & Ratings</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            title="Total Bookings"
            value="1,428"
            description="Up 14% from last month"
            trend={{ value: '14.2%', isPositive: true }}
          />
          <StatCard
            title="Gross Revenue"
            value={<MoneyText amountPaise={14280000} size="lg" />}
            description="Across 3 venues"
            trend={{ value: '8.5%', isPositive: true }}
          />
          <StatCard
            title="Venue Rating"
            value={<RatingStars rating={4.8} count={124} showNumber size="md" />}
            description="Average player review"
          />
        </div>
      </section>

      {/* Stepper */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Progress Stepper</h2>
        <Card className="p-6">
          <Stepper
            steps={[
              { id: '1', title: 'Ground & Slot', description: 'Select slot' },
              { id: '2', title: 'Player Details', description: 'Phone & info' },
              { id: '3', title: 'Payment', description: 'Pay via UPI/Card' },
              { id: '4', title: 'Confirmed', description: 'Booking pass' },
            ]}
            currentStepIndex={1}
          />
        </Card>
      </section>

      {/* Empty and Error states */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Empty & Error States</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <EmptyState
            title="No Bookings Yet"
            description="You don't have any upcoming matches scheduled. Browse grounds to book one."
            actionLabel="Browse Grounds"
            actionHref="/venues"
          />
          <ErrorState
            title="Unable to load availability"
            message="We could not connect to the booking server. Please check your network connection."
            onRetry={() => alert('Retry triggered')}
          />
        </div>
      </section>
    </div>
  );
}
