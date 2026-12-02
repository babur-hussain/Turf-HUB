'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Building2,
  MapPin,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Plus,
  Trash2,
  Camera,
  Layers,
  Info,
  LocateFixed,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { Stepper } from '@/components/ui/Stepper';
import { FormattedText } from '@/components/ui/FormattedText';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { rupeesToPaise } from '@/lib/utils';
import { toast } from 'sonner';

// Curated default high-resolution turf photography
const PRESET_PHOTOS = [
  {
    url: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018',
    title: 'Floodlit 5-a-side Turf Arena',
  },
  {
    url: 'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e',
    title: 'Box Cricket Netted Pitch',
  },
  {
    url: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2',
    title: 'Tournament Night Lighting',
  },
  {
    url: 'https://images.unsplash.com/photo-1622163642998-1ea32b0bbc67',
    title: 'High-Grip Pickleball Court',
  },
  {
    url: 'https://images.unsplash.com/photo-1551958219-acbc608c6377',
    title: 'Multi-Sport Campus Pavilion',
  },
];

const AVAILABLE_SPORTS = [
  { id: 'CRICKET', label: 'Box Cricket' },
  { id: 'FOOTBALL', label: 'Football (5/7-a-side)' },
  { id: 'PICKLEBALL', label: 'Pickleball' },
  { id: 'BADMINTON', label: 'Badminton' },
  { id: 'TENNIS', label: 'Lawn Tennis' },
  { id: 'PADEL', label: 'Padel' },
  { id: 'TABLE_TENNIS', label: 'Table Tennis' },
  { id: 'BASKETBALL', label: 'Basketball' },
  { id: 'VOLLEYBALL', label: 'Volleyball' },
  { id: 'KABADDI', label: 'Kabaddi' },
  { id: 'HOCKEY', label: 'Hockey' },
];

const AVAILABLE_AMENITIES = [
  'FLOODLIGHTS',
  'PARKING',
  'CHANGING_ROOMS',
  'AIR_CONDITIONED_WAITING',
  'DRINKING_WATER',
  'SHOWERS',
  'EQUIPMENT_RENTAL',
  'CAFETERIA',
  'SCOREBOARD',
  'SEATING_GALLERY',
  'WIFI',
  'FIRST_AID',
  'CCTV_SURVEILLANCE',
];

const POPULAR_CITIES = [
  { city: 'Bhopal', state: 'Madhya Pradesh', lat: 23.2599, lng: 77.4126 },
  { city: 'Indore', state: 'Madhya Pradesh', lat: 22.7196, lng: 75.8577 },
  { city: 'Betul', state: 'Madhya Pradesh', lat: 21.9042, lng: 77.9022 },
  { city: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lng: 77.5946 },
  { city: 'Mumbai', state: 'Maharashtra', lat: 19.076, lng: 72.8777 },
  { city: 'Delhi NCR', state: 'Delhi', lat: 28.6139, lng: 77.209 },
  { city: 'Hyderabad', state: 'Telangana', lat: 17.385, lng: 78.4867 },
  { city: 'Pune', state: 'Maharashtra', lat: 18.5204, lng: 73.8567 },
];

interface CourtForm {
  name: string;
  sport: string;
  sizeLabel: string;
  surface: string;
  capacity: number;
  slotDurationMinutes: 30 | 60 | 90 | 120;
  openTime: string;
  closeTime: string;
  hourlyPriceRupees: number;
}

export default function NewTurfRegistrationPage() {
  const router = useRouter();
  const client = getBrowserApiClient();
  const { user, activeTenantId, refreshTenantSession } = useOwnerAuth();

  const [stepIndex, setStepIndex] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State - Step 1: Branding & Profile
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedSports, setSelectedSports] = useState<string[]>(['CRICKET', 'FOOTBALL']);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([
    'FLOODLIGHTS',
    'PARKING',
    'CHANGING_ROOMS',
    'DRINKING_WATER',
  ]);
  const [contact, setContact] = useState('+919826011111');
  const [rules, setRules] = useState<string[]>([
    'Rubber studs or flat turf shoes only; metal spikes strictly prohibited',
    'Reporting time: 10 minutes prior to slot start time',
    'Smoking, alcohol, and chewing gum prohibited inside the arena',
  ]);
  const [newRule, setNewRule] = useState('');

  // Form State - Step 2: Location & GPS
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('Bhopal');
  const [state, setState] = useState('Madhya Pradesh');
  const [pincode, setPincode] = useState('462016');
  const [lat, setLat] = useState<number>(23.2599);
  const [lng, setLng] = useState<number>(77.4126);

  // Form State - Step 3: Multi-Court Configuration
  const [courts, setCourts] = useState<CourtForm[]>([
    {
      name: 'Pitch 1 (Main Arena)',
      sport: 'FOOTBALL',
      sizeLabel: '5-a-side (80ft x 50ft)',
      surface: 'FIFA Pro Synthetic Grass',
      capacity: 10,
      slotDurationMinutes: 60,
      openTime: '06:00',
      closeTime: '23:00',
      hourlyPriceRupees: 1200,
    },
  ]);

  // Form State - Step 4: Policy & Photos
  const [photoUrls, setPhotoUrls] = useState<string[]>(
    [PRESET_PHOTOS[0]?.url || '', PRESET_PHOTOS[1]?.url || '', PRESET_PHOTOS[2]?.url || ''].filter(
      Boolean,
    ),
  );
  const [newPhotoUrl, setNewPhotoUrl] = useState('');

  const steps = [
    { id: 'profile', title: '1. Facility Profile', description: 'Name, sports & amenities' },
    { id: 'location', title: '2. Location & GPS', description: 'Address & coordinates' },
    { id: 'courts', title: '3. Courts & Ground', description: 'Pitches, sizes & rates' },
    { id: 'policy', title: '4. Policy & Photos', description: 'Refund tiers & gallery' },
    { id: 'review', title: '5. Review & Submit', description: 'Go-live verification' },
  ];

  // Geolocation detector
  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser.');
      return;
    }
    toast.info('Detecting current device GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      pos => {
        const detectedLat = Number(pos.coords.latitude.toFixed(4));
        const detectedLng = Number(pos.coords.longitude.toFixed(4));
        // Boundary check for India: Lat 6 to 38, Lng 68 to 98
        if (detectedLat >= 6 && detectedLat <= 38 && detectedLng >= 68 && detectedLng <= 98) {
          setLat(detectedLat);
          setLng(detectedLng);
          toast.success(`Coordinates updated: [${detectedLat}, ${detectedLng}]`);
        } else {
          setLat(detectedLat);
          setLng(detectedLng);
          toast.warning(
            `Detected coordinates [${detectedLat}, ${detectedLng}] may be outside India boundary.`,
          );
        }
      },
      err => {
        toast.error(`Unable to retrieve location: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSelectCityPreset = (preset: (typeof POPULAR_CITIES)[0]) => {
    setCity(preset.city);
    setState(preset.state);
    setLat(preset.lat);
    setLng(preset.lng);
    toast.info(`Updated location to ${preset.city}, ${preset.state}`);
  };

  // Sport selection toggle
  const toggleSport = (sportId: string) => {
    if (selectedSports.includes(sportId)) {
      if (selectedSports.length === 1) {
        toast.error('At least one sport must be selected.');
        return;
      }
      setSelectedSports(selectedSports.filter(s => s !== sportId));
    } else {
      setSelectedSports([...selectedSports, sportId]);
    }
  };

  // Amenity selection toggle
  const toggleAmenity = (amenity: string) => {
    if (selectedAmenities.includes(amenity)) {
      setSelectedAmenities(selectedAmenities.filter(a => a !== amenity));
    } else {
      setSelectedAmenities([...selectedAmenities, amenity]);
    }
  };

  // Rule additions
  const handleAddRule = () => {
    if (!newRule.trim()) return;
    setRules([...rules, newRule.trim()]);
    setNewRule('');
  };

  const handleRemoveRule = (index: number) => {
    setRules(rules.filter((_, i) => i !== index));
  };

  // Court helpers
  const handleAddCourt = () => {
    const nextIdx = courts.length + 1;
    setCourts([
      ...courts,
      {
        name: `Pitch ${nextIdx} (Box Arena)`,
        sport: selectedSports[0] || 'CRICKET',
        sizeLabel: '6-a-side (100ft x 60ft)',
        surface: 'Synthetic Turf / Artificial Grass',
        capacity: 12,
        slotDurationMinutes: 60,
        openTime: '06:00',
        closeTime: '23:00',
        hourlyPriceRupees: 1000,
      },
    ]);
  };

  const handleRemoveCourt = (index: number) => {
    if (courts.length <= 1) {
      toast.error('At least one court is required.');
      return;
    }
    setCourts(courts.filter((_, i) => i !== index));
  };

  const handleUpdateCourt = (index: number, field: keyof CourtForm, value: any) => {
    const target = courts[index];
    if (!target) return;
    const updated = [...courts];
    updated[index] = { ...target, [field]: value } as CourtForm;
    setCourts(updated);
  };

  // Photo helpers
  const handleAddPhoto = () => {
    if (!newPhotoUrl.trim()) return;
    if (!newPhotoUrl.startsWith('http://') && !newPhotoUrl.startsWith('https://')) {
      toast.error('Please enter a valid HTTP/HTTPS image URL.');
      return;
    }
    if (photoUrls.includes(newPhotoUrl.trim())) {
      toast.warning('This photo is already added.');
      return;
    }
    setPhotoUrls([...photoUrls, newPhotoUrl.trim()]);
    setNewPhotoUrl('');
  };

  const handleRemovePhoto = (url: string) => {
    if (photoUrls.length <= 3) {
      toast.error('Minimum 3 photos are strictly required for marketplace listing.');
      return;
    }
    setPhotoUrls(photoUrls.filter(u => u !== url));
  };

  // Validation before proceeding per step
  const validateStep = (index: number): boolean => {
    if (index === 0) {
      if (!name.trim() || name.length < 3) {
        toast.error('Venue name must be at least 3 characters.');
        return false;
      }
      if (!description.trim() || description.length < 50) {
        toast.error(
          `Description must be at least 50 characters for approval (currently ${description.length}).`,
        );
        return false;
      }
      if (selectedSports.length === 0) {
        toast.error('Select at least one supported sport.');
        return false;
      }
      if (!contact.trim()) {
        toast.error('Official contact number is required.');
        return false;
      }
      return true;
    }

    if (index === 1) {
      if (!line1.trim()) {
        toast.error('Address line 1 is required.');
        return false;
      }
      if (!city.trim()) {
        toast.error('City is required.');
        return false;
      }
      if (!state.trim()) {
        toast.error('State is required.');
        return false;
      }
      if (!pincode.trim() || pincode.length !== 6) {
        toast.error('Valid 6-digit Indian PIN code is required.');
        return false;
      }
      if (lat < 6 || lat > 38 || lng < 68 || lng > 98) {
        toast.error(`Coordinates [${lat}, ${lng}] must be within India (Lat: 6-38, Lng: 68-98).`);
        return false;
      }
      return true;
    }

    if (index === 2) {
      if (courts.length === 0) {
        toast.error('At least one court / pitch is required.');
        return false;
      }
      for (const [idx, c] of courts.entries()) {
        if (!c.name.trim()) {
          toast.error(`Court #${idx + 1} requires a valid name.`);
          return false;
        }
        if (!c.hourlyPriceRupees || c.hourlyPriceRupees < 100) {
          toast.error(`Court "${c.name}" hourly rate must be at least ₹100.`);
          return false;
        }
      }
      return true;
    }

    if (index === 3) {
      if (photoUrls.length < 3) {
        toast.error(`Minimum 3 facility photos required (currently ${photoUrls.length}).`);
        return false;
      }
      return true;
    }

    return true;
  };

  const handleNext = () => {
    if (validateStep(stepIndex)) {
      setStepIndex(prev => Math.min(prev + 1, steps.length - 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handlePrev = () => {
    setStepIndex(prev => Math.max(prev - 1, 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // FINAL SUBMISSION HANDLER
  const handleSubmitFacility = async () => {
    if (!validateStep(0) || !validateStep(1) || !validateStep(2) || !validateStep(3)) {
      return;
    }

    setIsSubmitting(true);
    try {
      // Ensure tenant membership is active
      let currentTenantId =
        activeTenantId ||
        (typeof window !== 'undefined' ? sessionStorage.getItem('turfhub_active_tenant') : null);
      if (!currentTenantId) {
        toast.info('Verifying facility account membership...');
        await refreshTenantSession();
        currentTenantId =
          typeof window !== 'undefined' ? sessionStorage.getItem('turfhub_active_tenant') : null;
      }

      toast.info('Step 1/4: Registering facility profile in DRAFT status...');

      // Cancellation policy tiers (hours ascending, refunds non-decreasing)
      const cancellationPolicy = {
        tiers: [
          { hoursBeforeStart: 6, refundPercent: 50 },
          { hoursBeforeStart: 24, refundPercent: 100 },
        ],
      };

      // 1. Create Venue
      const venuePayload = {
        name: name.trim(),
        description: description.trim(),
        sports: selectedSports,
        amenities: selectedAmenities,
        photos: photoUrls,
        address: {
          line1: line1.trim(),
          line2: line2.trim() || undefined,
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
        },
        location: {
          lat: Number(lat),
          lng: Number(lng),
        },
        contact: contact.trim(),
        rules,
        cancellationPolicy,
        timezone: 'Asia/Kolkata',
      };

      const createdVenue = await client.owner.createVenue(venuePayload);
      const venueId = createdVenue?._id || createdVenue?.id;

      if (!venueId) {
        throw new Error('Failed to retrieve ID for registered venue.');
      }

      // 2. Create Courts (Grounds)
      for (const court of courts) {
        toast.info(`Step 2/4: Creating ${court.name}...`);
        const operatingHours = [0, 1, 2, 3, 4, 5, 6].map(dayOfWeek => ({
          dayOfWeek,
          open: court.openTime,
          close: court.closeTime,
        }));

        const groundPayload = {
          name: court.name.trim(),
          sport: court.sport,
          sizeLabel: court.sizeLabel,
          surface: court.surface,
          capacity: Number(court.capacity) || 10,
          slotDurationMinutes: Number(court.slotDurationMinutes) as 30 | 60 | 90 | 120,
          operatingHours,
          status: 'ACTIVE',
        };

        const createdGround = await client.owner.createGround(venueId, groundPayload);
        const groundId = createdGround?._id || createdGround?.id;

        // 3. Create Baseline 60-day Pricing Rules (RULE 1: Integer Paise!)
        if (groundId) {
          toast.info(`Step 3/4: Generating 60-day slot pricing for ${court.name}...`);
          const today = new Date();
          const pastDate = new Date(today.getTime() - 24 * 60 * 60 * 1000);
          const futureDate = new Date(today.getTime() + 365 * 24 * 60 * 60 * 1000);

          // Convert Rupees to Integer Paise (MANDATORY RULE 1)
          const basePricePaise = rupeesToPaise(court.hourlyPriceRupees);

          try {
            await client.owner.createPricingRule(groundId, {
              name: `${court.name} Standard Baseline Rate`,
              dayType: 'ALL' as any,
              startTime: court.openTime,
              endTime: court.closeTime,
              pricePaise: basePricePaise,
              priority: 1,
              validFrom: pastDate.toISOString(),
              validTo: futureDate.toISOString(),
              active: true,
            });
          } catch (pricingErr: any) {
            console.warn('Pricing rule creation error:', pricingErr);
          }
        }
      }

      // 4. Submit Venue for Admin Review Queue
      try {
        toast.info('Step 4/4: Submitting venue to Admin moderation queue...');
        await client.owner.submitVenueForReview(venueId);
        toast.success('Facility registered and submitted for approval successfully!');
      } catch (reviewErr: any) {
        toast.success(
          'Facility and courts registered successfully! Venue is saved in Draft status.',
        );
      }

      window.location.href = '/venues';
    } catch (err: any) {
      const detailsMsg = Array.isArray(err.details)
        ? err.details.join(', ')
        : typeof err.details === 'string'
          ? err.details
          : '';
      toast.error(detailsMsg || err.message || 'Failed to complete venue registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 max-w-4xl mx-auto pb-16 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <Link
            href="/venues"
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to My Turfs</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            Register New Sports Turf
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Follow the 5-step facility onboarding workflow to list your artificial turf or sports
            arena.
          </p>
        </div>
      </div>

      {/* Progress Stepper */}
      <Card className="p-4 rounded-2xl border border-border shadow-xs">
        <Stepper
          steps={steps}
          currentStepIndex={stepIndex}
          onStepClick={idx => {
            if (idx <= stepIndex) setStepIndex(idx);
          }}
        />
      </Card>

      {/* STEP 1: FACILITY PROFILE */}
      {stepIndex === 0 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              <span>Step 1: Facility Branding & Sports Profile</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Provide the commercial name, sports activities offered, and facility amenities.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Facility / Turf Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Apex Football Turf & Box Cricket"
                value={name}
                onChange={e => setName(e.target.value)}
                className="h-11"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-foreground">
                  Description <span className="text-destructive">*</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${description.length < 50 ? 'text-amber-600' : 'text-emerald-600'}`}
                >
                  {description.length} / 50 min chars
                </span>
              </div>
              <Textarea
                placeholder="Describe your sports complex, turf surface specifications, lighting quality, parking, and match amenities in detail..."
                value={description}
                onChange={e => setDescription(e.target.value)}
                rows={4}
                className="resize-none"
              />
              {description.includes('**') && (
                <div className="mt-2 p-2.5 rounded-lg bg-muted/40 border border-border text-xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                    Live Preview:
                  </span>
                  <p className="text-foreground/90 leading-relaxed whitespace-pre-line">
                    <FormattedText text={description} />
                  </p>
                </div>
              )}
            </div>

            {/* Multi-sport Selection */}
            <div>
              <label className="text-xs font-bold text-foreground block mb-2">
                Supported Sports <span className="text-destructive">*</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {AVAILABLE_SPORTS.map(sport => {
                  const isSelected = selectedSports.includes(sport.id);
                  return (
                    <button
                      key={sport.id}
                      type="button"
                      onClick={() => toggleSport(sport.id)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                        isSelected
                          ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                          : 'bg-background text-foreground border-border hover:bg-muted'
                      }`}
                    >
                      {sport.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Official Contact */}
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Official Venue Helpline Phone <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="+919826011111"
                value={contact}
                onChange={e => setContact(e.target.value)}
                className="h-11 font-mono text-xs max-w-sm"
              />
            </div>

            {/* Amenities Checklist */}
            <div>
              <label className="text-xs font-bold text-foreground block mb-2">
                Facility Amenities
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {AVAILABLE_AMENITIES.map(amenity => {
                  const isChecked = selectedAmenities.includes(amenity);
                  return (
                    <button
                      key={amenity}
                      type="button"
                      onClick={() => toggleAmenity(amenity)}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-left text-xs font-medium transition-all ${
                        isChecked
                          ? 'border-primary bg-primary/5 text-primary font-bold'
                          : 'border-border bg-background text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                          isChecked ? 'bg-primary border-primary text-white' : 'border-border'
                        }`}
                      >
                        {isChecked && <CheckCircle2 className="w-3 h-3" />}
                      </div>
                      <span className="truncate">{amenity.replace(/_/g, ' ')}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Arena Rules */}
            <div className="space-y-2 pt-2">
              <label className="text-xs font-bold text-foreground block">
                Facility Rules & Guidelines
              </label>
              <div className="space-y-1.5">
                {rules.map((rule, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-muted/30 border border-border text-xs"
                  >
                    <span>{rule}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRule(idx)}
                      className="text-muted-foreground hover:text-destructive p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder="e.g. No metal spikes allowed on turf..."
                  value={newRule}
                  onChange={e => setNewRule(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddRule();
                    }
                  }}
                  className="h-10 text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAddRule}
                  className="text-xs font-semibold"
                >
                  Add Rule
                </Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* STEP 2: LOCATION & GPS */}
      {stepIndex === 1 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <MapPin className="w-5 h-5 text-primary" />
              <span>Step 2: Location, Postal Address & GPS</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Accurate GPS coordinates are required for player navigation and distance calculations.
            </p>
          </div>

          {/* Quick Preset Cities */}
          <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-2">
            <span className="text-xs font-bold text-muted-foreground block">
              Quick City Presets (India)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {POPULAR_CITIES.map(c => (
                <button
                  key={c.city}
                  type="button"
                  onClick={() => handleSelectCityPreset(c)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-all ${
                    city === c.city
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-card text-foreground border-border hover:bg-muted'
                  }`}
                >
                  {c.city}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Address Line 1 <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Plot 14, Sports Complex, Near City Mall"
                value={line1}
                onChange={e => setLine1(e.target.value)}
                className="h-11"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Address Line 2 (Landmark / Area)
              </label>
              <Input
                placeholder="e.g. Arera Colony, E-Sector"
                value={line2}
                onChange={e => setLine2(e.target.value)}
                className="h-11"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  City <span className="text-destructive">*</span>
                </label>
                <Input
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  className="h-11 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  State <span className="text-destructive">*</span>
                </label>
                <Input
                  value={state}
                  onChange={e => setState(e.target.value)}
                  className="h-11 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  PIN Code <span className="text-destructive">*</span>
                </label>
                <Input
                  maxLength={6}
                  value={pincode}
                  onChange={e => setPincode(e.target.value)}
                  className="h-11 font-mono text-xs"
                />
              </div>
            </div>

            {/* GPS Coordinates Section */}
            <div className="p-5 rounded-2xl border border-primary/20 bg-primary/5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <LocateFixed className="w-4 h-4 text-primary" />
                    <span>Precise GPS Coordinates (India: Lat 6-38°N, Lng 68-98°E)</span>
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Required for map pins and live distance calculation.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDetectLocation}
                  className="gap-1.5 text-xs font-bold h-9 bg-background"
                >
                  <LocateFixed className="w-3.5 h-3.5 text-primary" />
                  <span>Auto-Detect Current GPS</span>
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                    Latitude (°N)
                  </label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={lat}
                    onChange={e => setLat(parseFloat(e.target.value) || 0)}
                    className="h-10 font-mono text-xs bg-background"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                    Longitude (°E)
                  </label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={lng}
                    onChange={e => setLng(parseFloat(e.target.value) || 0)}
                    className="h-10 font-mono text-xs bg-background"
                  />
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* STEP 3: COURTS & PITCH CONFIGURATION */}
      {stepIndex === 2 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Layers className="w-5 h-5 text-primary" />
                <span>Step 3: Pitches & Courts Configuration</span>
              </h2>
              <p className="text-xs text-muted-foreground">
                Configure every ground, playing surface, operating hours, and standard hourly slot
                price.
              </p>
            </div>
            <Button
              type="button"
              onClick={handleAddCourt}
              size="sm"
              className="gap-1.5 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Court</span>
            </Button>
          </div>

          <div className="space-y-6">
            {courts.map((court, idx) => (
              <div
                key={idx}
                className="p-5 rounded-2xl border border-border bg-card space-y-4 relative"
              >
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-bold text-xs bg-muted">
                      Court #{idx + 1}
                    </Badge>
                    <span className="font-bold text-sm text-foreground">{court.name}</span>
                  </div>
                  {courts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCourt(idx)}
                      className="text-muted-foreground hover:text-destructive p-1 rounded-md"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-foreground block mb-1">
                      Court / Pitch Name
                    </label>
                    <Input
                      value={court.name}
                      onChange={e => handleUpdateCourt(idx, 'name', e.target.value)}
                      placeholder="e.g. Court 1 (Main Pitch)"
                      className="h-10 text-xs"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground block mb-1">
                      Primary Sport
                    </label>
                    <select
                      value={court.sport}
                      onChange={e => handleUpdateCourt(idx, 'sport', e.target.value)}
                      className="w-full h-10 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus:ring-2 focus:ring-primary focus:outline-none"
                    >
                      {AVAILABLE_SPORTS.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground block mb-1">
                      Size / Format Label
                    </label>
                    <Input
                      value={court.sizeLabel}
                      onChange={e => handleUpdateCourt(idx, 'sizeLabel', e.target.value)}
                      placeholder="e.g. 5-a-side (80ft x 50ft)"
                      className="h-10 text-xs"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground block mb-1">
                      Surface Type
                    </label>
                    <Input
                      value={court.surface}
                      onChange={e => handleUpdateCourt(idx, 'surface', e.target.value)}
                      placeholder="e.g. FIFA Pro Synthetic Turf"
                      className="h-10 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs font-bold text-foreground block mb-1">
                        Open Time
                      </label>
                      <Input
                        type="time"
                        value={court.openTime}
                        onChange={e => handleUpdateCourt(idx, 'openTime', e.target.value)}
                        className="h-10 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-foreground block mb-1">
                        Close Time
                      </label>
                      <Input
                        type="time"
                        value={court.closeTime}
                        onChange={e => handleUpdateCourt(idx, 'closeTime', e.target.value)}
                        className="h-10 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-foreground block mb-1">
                      Hourly Slot Price (₹) <span className="text-destructive">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                        ₹
                      </span>
                      <Input
                        type="number"
                        min={100}
                        step={50}
                        value={court.hourlyPriceRupees}
                        onChange={e =>
                          handleUpdateCourt(idx, 'hourlyPriceRupees', parseInt(e.target.value) || 0)
                        }
                        className="h-10 pl-7 font-bold text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* STEP 4: CANCELLATION POLICY & PHOTOGRAPHY */}
      {stepIndex === 3 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Camera className="w-5 h-5 text-primary" />
              <span>Step 4: Photography Gallery & Cancellation Policy</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Marketplace rules strictly require at least 3 high-resolution photos and transparent
              cancellation tiers.
            </p>
          </div>

          {/* Preset Photos Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <span>Facility Photo Gallery</span>
                <span className="text-emerald-600 font-mono text-[11px] font-bold">
                  ({photoUrls.length} photos added • min 3 required)
                </span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {photoUrls.map((url, idx) => (
                <div
                  key={idx}
                  className="relative aspect-video rounded-xl overflow-hidden border border-border group bg-muted"
                >
                  <img src={url} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(url)}
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 text-white hover:bg-destructive transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Add Custom Photo URL */}
            <div className="flex gap-2 pt-2">
              <Input
                placeholder="Paste HTTPS image URL (or use curated presets below)..."
                value={newPhotoUrl}
                onChange={e => setNewPhotoUrl(e.target.value)}
                className="h-10 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleAddPhoto}
                className="text-xs font-semibold shrink-0"
              >
                Add Photo
              </Button>
            </div>

            {/* Quick Pick Presets */}
            <div className="p-3 rounded-2xl bg-muted/30 border border-border space-y-2">
              <span className="text-[11px] font-bold text-muted-foreground block">
                Curated High-Res Arena Presets:
              </span>
              <div className="flex flex-wrap gap-2">
                {PRESET_PHOTOS.map((preset, idx) => {
                  const isAdded = photoUrls.includes(preset.url);
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={isAdded}
                      onClick={() => setPhotoUrls([...photoUrls, preset.url])}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border text-left transition-all ${
                        isAdded
                          ? 'opacity-50 cursor-not-allowed border-border bg-muted'
                          : 'border-border bg-card hover:border-primary text-foreground'
                      }`}
                    >
                      + {preset.title}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Cancellation Policy */}
          <div className="p-5 rounded-2xl border border-border bg-muted/20 space-y-3">
            <h3 className="text-xs font-bold text-foreground">Standard Cancellation Policy</h3>
            <p className="text-xs text-muted-foreground">
              Applied automatically for booking cancellations in accordance with consumer
              transparency guidelines:
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
              <div className="p-3 rounded-xl bg-card border border-border">
                <span className="font-bold text-emerald-600 block">100% Refund</span>
                <span className="text-muted-foreground">
                  Cancelled &gt; 24 hours before slot start
                </span>
              </div>
              <div className="p-3 rounded-xl bg-card border border-border">
                <span className="font-bold text-amber-600 block">50% Partial Refund</span>
                <span className="text-muted-foreground">
                  Cancelled 6 to 24 hours before slot start
                </span>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* STEP 5: REVIEW & GO-LIVE SUBMISSION */}
      {stepIndex === 4 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              <span>Step 5: Facility Verification & Review Submission</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Verify all details before submitting. Once submitted, your facility is queued for
              review by TurfHub Operations.
            </p>
          </div>

          {/* Summary Checklist */}
          <div className="space-y-3 p-5 rounded-2xl bg-muted/30 border border-border">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Pre-Launch Verification
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-2 text-emerald-600 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Description at least 50 characters ({description.length} chars)</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-600 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  India Boundary GPS [{lat}, {lng}]
                </span>
              </div>
              <div className="flex items-center gap-2 text-emerald-600 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{courts.length} Active Pitches Configured</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-600 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{photoUrls.length} Photos Validated</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-600 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Automated 60-Day Pricing Baseline</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-600 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Statutory 2.5% Commission Agreement</span>
              </div>
            </div>
          </div>

          {/* Submission Notice */}
          <div className="p-4 rounded-2xl bg-primary/5 border border-primary/20 text-xs text-muted-foreground space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-foreground">
              <Info className="w-4 h-4 text-primary" />
              <span>What happens next?</span>
            </div>
            <p>
              Your sports turf will be created, court dimensions saved, 60-day slot pricing
              generated, and the venue will transition into{' '}
              <strong className="text-foreground">PENDING_REVIEW</strong> status. The Admin
              Moderation team inspects ground specifications within 24 hours.
            </p>
          </div>

          {/* Final Submit CTA */}
          <div className="pt-2">
            <Button
              size="lg"
              onClick={handleSubmitFacility}
              isLoading={isSubmitting}
              className="w-full gap-2 font-bold bg-primary text-primary-foreground shadow-md h-12 text-sm"
            >
              <Sparkles className="w-4 h-4 stroke-[2.5]" />
              <span>Submit Turf for Review & Approval</span>
            </Button>
          </div>
        </Card>
      )}

      {/* Navigation Buttons */}
      <div className="flex items-center justify-between pt-4 border-t border-border">
        {stepIndex > 0 ? (
          <Button variant="outline" onClick={handlePrev} className="gap-2 text-xs font-semibold">
            <ArrowLeft className="w-4 h-4" />
            <span>Previous Step</span>
          </Button>
        ) : (
          <div />
        )}

        {stepIndex < steps.length - 1 && (
          <Button
            onClick={handleNext}
            className="gap-2 text-xs font-bold bg-primary text-primary-foreground"
          >
            <span>Continue</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
