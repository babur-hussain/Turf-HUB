'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search, SlidersHorizontal, Navigation, RotateCcw, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/Sheet';
import { VenueCard } from '@/components/discovery/VenueCard';
import { SportIcon } from '@/components/common/SportIcon';
import { Skeleton } from '@/components/ui/Skeleton';
import { getBrowserApiClient } from '@/lib/api/browser';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from 'sonner';
import { useCity } from '@/lib/location/city-context';

import { ALL_SPORTS_META } from '@turfhub/shared';

const SPORTS = ALL_SPORTS_META.map(s => ({ id: s.id, label: s.labels.en }));

const AMENITIES = [
  { id: 'floodlights', label: 'Floodlights' },
  { id: 'parking', label: 'Parking' },
  { id: 'changingRooms', label: 'Changing Rooms' },
  { id: 'drinkingWater', label: 'Drinking Water' },
  { id: 'washroom', label: 'Washroom' },
  { id: 'equipmentRental', label: 'Equipment Rental' },
  { id: 'cctv', label: 'CCTV' },
];

function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function VenuesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedCity, openCityPicker, liveCities } = useCity();

  // Search and filter state from URL
  const initialCity = searchParams.get('city') || 'All Cities';
  const initialSport = searchParams.get('sport') || '';
  const initialQuery = searchParams.get('q') || '';
  const initialDate = searchParams.get('date') || '';
  const initialTimeWindow = searchParams.get('timeWindow') || '';
  const initialNear = searchParams.get('near') === '1';
  const initialSortParam = searchParams.get('sort');
  const resolvedInitialSort =
    initialSortParam === 'price_asc' ||
    initialSortParam === 'price_desc' ||
    initialSortParam === 'distance' ||
    initialSortParam === 'rating'
      ? initialSortParam
      : initialNear
        ? 'distance'
        : 'rating';

  const [city, setCity] = useState(initialCity);
  const [sport, setSport] = useState(initialSport);
  const [dateFilter, setDateFilter] = useState(initialDate);
  const [timeWindowFilter, setTimeWindowFilter] = useState(initialTimeWindow);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [maxPrice, setMaxPrice] = useState<number>(5000);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'rating' | 'price_asc' | 'price_desc' | 'distance'>(
    resolvedInitialSort,
  );
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

  // Sync city selection from CityPicker modal
  const prevSelectedCityRef = React.useRef(selectedCity);
  useEffect(() => {
    if (selectedCity && selectedCity !== prevSelectedCityRef.current) {
      prevSelectedCityRef.current = selectedCity;
      setCity(selectedCity);
      const params = new URLSearchParams(searchParams.toString());
      params.set('city', selectedCity);
      router.replace(`/venues?${params.toString()}`);
    }
  }, [selectedCity, router, searchParams]);

  // Sync debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Read saved approximate coordinates from sessionStorage if near=1
  useEffect(() => {
    if (initialNear && typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('turfhub_coords');
        if (stored) {
          setUserCoords(JSON.parse(stored));
        }
      } catch {
        // ignore
      }
    }
  }, [initialNear]);

  // Geolocation handler (rounds to 2 decimal places ~1.1km for privacy)
  const handleNearMe = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setIsLocating(false);
        const approxLat = Number(pos.coords.latitude.toFixed(2));
        const approxLng = Number(pos.coords.longitude.toFixed(2));
        const coords = { lat: approxLat, lng: approxLng };
        setUserCoords(coords);
        sessionStorage.setItem('turfhub_coords', JSON.stringify(coords));
        setSortBy('distance');

        // Update URL with near=1 only (Zero PII or coordinates in URL)
        const params = new URLSearchParams(searchParams.toString());
        params.set('near', '1');
        router.replace(`/venues?${params.toString()}`);
        toast.success('Location updated! Sorting venues by distance.');
      },
      err => {
        setIsLocating(false);
        toast.error(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. You can select your city manually.'
            : 'Unable to retrieve location.',
        );
      },
      { timeout: 10000 },
    );
  };

  const handleResetFilters = () => {
    setCity('All Cities');
    setSport('');
    setDateFilter('');
    setTimeWindowFilter('');
    setSearchQuery('');
    setDebouncedQuery('');
    setMaxPrice(5000);
    setSelectedAmenities([]);
    setSortBy('rating');
    router.replace('/venues');
  };

  // Fetch live venues
  const client = getBrowserApiClient();
  const {
    data: venuesData,
    isLoading,
    error,
  } = useQuery({
    queryKey: queryKeys.venues.list({
      city: city !== 'All Cities' ? city : undefined,
      sport: sport || undefined,
      q: debouncedQuery || undefined,
      date: dateFilter || undefined,
      timeWindow: timeWindowFilter || undefined,
    }),
    queryFn: async () => {
      const params: Record<string, string | number> = { status: 'LIVE', limit: 50 };
      if (city !== 'All Cities') params.city = city;
      if (sport) params.sport = sport;
      if (debouncedQuery) params.q = debouncedQuery;
      if (dateFilter) params.date = dateFilter;
      if (timeWindowFilter && timeWindowFilter !== 'ALL') params.timeWindow = timeWindowFilter;
      const res = await client.venues.search(params);
      return Array.isArray(res) ? res : res?.items || res?.data || [];
    },
    staleTime: 60000,
  });

  // Filter & Sort client-side for dynamic pricing & distance
  const processedVenues = useMemo(() => {
    if (!venuesData) return [];

    type RawVenue = {
      _id?: string;
      id?: string;
      slug: string;
      name: string;
      city?: string;
      locality?: string;
      address?: { city?: string; locality?: string; line1?: string };
      images?: string[];
      coverImageUrl?: string;
      coverUrl?: string;
      sports?: string[];
      amenities?: Record<string, boolean>;
      averageRating?: number;
      reviewCount?: number;
      rating?: { avg?: number; count?: number };
      startingPricePaise?: number;
      minPricePaise?: number;
      distanceMeters?: number;
      location?: { coordinates?: [number, number] };
    };

    let list = (venuesData as RawVenue[]).map(v => {
      const startingPricePaise = v.startingPricePaise || v.minPricePaise || 120000;
      let distanceKm: number | undefined;

      if (userCoords && v.location?.coordinates) {
        // v.location.coordinates is [lng, lat]
        const [venueLng, venueLat] = v.location.coordinates;
        distanceKm = calculateDistanceKm(userCoords.lat, userCoords.lng, venueLat, venueLng);
      } else if (v.distanceMeters !== undefined) {
        distanceKm = Math.round((v.distanceMeters / 1000) * 10) / 10;
      }

      return {
        id: v._id || v.id || v.slug,
        slug: v.slug,
        name: v.name,
        city: v.city || v.address?.city || '',
        locality: v.locality || v.address?.locality || v.address?.line1,
        coverImageUrl: v.coverUrl || v.images?.[0] || v.coverImageUrl,
        sports: v.sports || [],
        amenities: v.amenities || {},
        averageRating: v.rating?.avg ?? v.averageRating ?? 4.8,
        reviewCount: v.rating?.count ?? v.reviewCount ?? 0,
        startingPricePaise,
        distanceKm,
      };
    });

    // Max Price filter (paise)
    list = list.filter(v => v.startingPricePaise <= maxPrice * 100);

    // Amenities filter
    if (selectedAmenities.length > 0) {
      list = list.filter(v => selectedAmenities.every(a => v.amenities && v.amenities[a]));
    }

    // Sort
    if (sortBy === 'distance') {
      list.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    } else if (sortBy === 'price_asc') {
      list.sort((a, b) => a.startingPricePaise - b.startingPricePaise);
    } else if (sortBy === 'price_desc') {
      list.sort((a, b) => b.startingPricePaise - a.startingPricePaise);
    } else {
      // rating
      list.sort((a, b) => b.averageRating - a.averageRating);
    }

    return list;
  }, [venuesData, maxPrice, selectedAmenities, sortBy, userCoords]);

  // Sidebar Filter Component
  const FilterContent = (
    <div className="space-y-6">
      {/* Search Input */}
      <div>
        <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block mb-1.5">
          Search
        </label>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
          <Input
            placeholder="Search venue name, area..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {/* City */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            City
          </label>
          <button
            type="button"
            onClick={openCityPicker}
            className="text-xs text-primary hover:underline font-semibold flex items-center gap-1 cursor-pointer"
          >
            Change / Search
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openCityPicker}
            className="flex-1 px-3 py-2 bg-background border border-input rounded-xl text-sm font-medium text-left flex items-center justify-between hover:border-primary/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2 truncate">
              <MapPin className="w-3.5 h-3.5 text-primary group-hover:scale-110 transition-transform shrink-0" />
              <span className="truncate">{city}</span>
            </div>
          </button>
          {city !== 'All Cities' && (
            <button
              type="button"
              onClick={() => {
                setCity('All Cities');
                const params = new URLSearchParams(searchParams.toString());
                params.delete('city');
                router.replace(`/venues?${params.toString()}`);
              }}
              className="px-2.5 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground border border-input rounded-xl hover:bg-muted transition-colors cursor-pointer"
              title="Show All Cities"
            >
              All
            </button>
          )}
        </div>
        {liveCities.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {liveCities.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setCity(c);
                  const params = new URLSearchParams(searchParams.toString());
                  params.set('city', c);
                  router.replace(`/venues?${params.toString()}`);
                }}
                className={`text-[11px] px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                  city.toLowerCase() === c.toLowerCase()
                    ? 'bg-primary text-primary-foreground font-bold'
                    : 'bg-muted/70 text-muted-foreground hover:text-foreground'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sport Selector */}
      <div>
        <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block mb-2">
          Sport
        </label>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSport('')}
            className={`px-2.5 py-1 text-xs rounded-md font-medium transition-all ${
              sport === ''
                ? 'bg-primary text-primary-foreground font-semibold'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            All
          </button>
          {SPORTS.map(s => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSport(s.id === sport ? '' : s.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md font-medium transition-all ${
                sport === s.id
                  ? 'bg-primary text-primary-foreground font-semibold'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              <SportIcon sport={s.id} className="w-3 h-3" />
              <span>{s.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Price Slider */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Max Price / Hour
          </label>
          <span className="text-sm font-bold text-foreground">₹{maxPrice}</span>
        </div>
        <input
          type="range"
          min={500}
          max={5000}
          step={200}
          value={maxPrice}
          onChange={e => setMaxPrice(Number(e.target.value))}
          className="w-full accent-primary cursor-pointer"
        />
        <div className="flex justify-between text-[11px] text-muted-foreground mt-1">
          <span>₹500</span>
          <span>₹5,000</span>
        </div>
      </div>

      {/* Amenities Checkboxes */}
      <div>
        <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block mb-2">
          Amenities
        </label>
        <div className="space-y-2">
          {AMENITIES.map(a => {
            const checked = selectedAmenities.includes(a.id);
            return (
              <label
                key={a.id}
                className="flex items-center gap-2.5 text-xs text-foreground cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={e => {
                    if (e.target.checked) {
                      setSelectedAmenities(prev => [...prev, a.id]);
                    } else {
                      setSelectedAmenities(prev => prev.filter(x => x !== a.id));
                    }
                  }}
                  className="rounded border-input text-primary focus:ring-primary w-4 h-4"
                />
                <span>{a.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Clear Filters */}
      <div className="pt-2">
        <Button
          variant="outline"
          size="sm"
          onClick={handleResetFilters}
          className="w-full text-xs text-muted-foreground"
        >
          <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
          Reset All Filters
        </Button>
      </div>
    </div>
  );

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-7xl">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Sports Grounds & Turfs
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {processedVenues.length} available venues with instant slot lock
          </p>
        </div>

        {/* Sort & Near Me Buttons */}
        <div className="flex items-center gap-2.5">
          <Button
            variant={sortBy === 'distance' ? 'default' : 'outline'}
            size="sm"
            onClick={handleNearMe}
            isLoading={isLocating}
            className="text-xs font-semibold"
          >
            <Navigation className="w-3.5 h-3.5 mr-1.5" />
            Near Me
          </Button>

          {/* Sort Dropdown */}
          <select
            value={sortBy}
            onChange={e =>
              setSortBy(e.target.value as 'rating' | 'price_asc' | 'price_desc' | 'distance')
            }
            className="px-3 py-1.5 bg-card border border-input rounded-lg text-xs font-semibold text-foreground focus:ring-2 focus:ring-primary focus:outline-none cursor-pointer"
          >
            <option value="rating">Top Rated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            {userCoords && <option value="distance">Nearest First</option>}
          </select>

          {/* Mobile Filter Button */}
          <div className="lg:hidden">
            <Sheet open={isMobileFiltersOpen} onOpenChange={setIsMobileFiltersOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm" className="text-xs font-semibold">
                  <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                  Filters
                </Button>
              </SheetTrigger>
              <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-2xl">
                <SheetHeader className="mb-4">
                  <SheetTitle>Filter Grounds</SheetTitle>
                </SheetHeader>
                {FilterContent}
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>

      {/* Main Grid with Left Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Desktop Sidebar Filters */}
        <aside className="hidden lg:block lg:col-span-1">
          <div className="sticky top-24 bg-card rounded-2xl border border-border p-5 shadow-sm">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-border">
              <span className="font-bold text-sm text-foreground flex items-center gap-1.5">
                <SlidersHorizontal className="w-4 h-4 text-primary" />
                Filters
              </span>
            </div>
            {FilterContent}
          </div>
        </aside>

        {/* Venues Grid */}
        <div className="lg:col-span-3">
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="rounded-2xl border border-border p-4 space-y-3">
                  <Skeleton className="aspect-[16/10] w-full rounded-xl" />
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-8 w-full mt-2" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="p-8 text-center bg-card rounded-2xl border border-border">
              <p className="text-destructive font-semibold mb-2">Failed to load venues</p>
              <Button onClick={() => window.location.reload()} size="sm">
                Try Again
              </Button>
            </div>
          ) : processedVenues.length === 0 ? (
            <div className="py-16 px-4 text-center bg-card rounded-2xl border border-border space-y-4">
              <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-foreground">No matching grounds found</h3>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                Try adjusting your city, sport, or price filter to find available turfs.
              </p>
              <Button onClick={handleResetFilters} variant="outline" size="sm">
                Reset All Filters
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {processedVenues.map(venue => (
                <VenueCard key={venue.id} {...venue} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function VenuesPage() {
  return (
    <Suspense fallback={<div className="container mx-auto p-8 text-center">Loading turfs...</div>}>
      <VenuesContent />
    </Suspense>
  );
}
