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
import { FormattedText } from '@/components/common/FormattedText';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

// Default curated sports ground photography for instant preview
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

  const [stepIndex, setStepIndex] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form State - Step 1: Profile
  const [name, setName] = useState('');
  const [description, setDescription] = useState(
    'Premier sports ground featuring floodlit international-grade synthetic turf, modern changing rooms, and box cricket arena.',
  );
  const [contactPhone, setContactPhone] = useState('+919876543210');
  const [selectedSports, setSelectedSports] = useState<string[]>(['FOOTBALL', 'CRICKET']);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([
    'FLOODLIGHTS',
    'PARKING',
    'CHANGING_ROOMS',
    'DRINKING_WATER',
  ]);
  const [customRule, setCustomRule] = useState('');
  const [rules, setRules] = useState<string[]>([
    'Rubber studs or flat turf shoes only (spikes strictly prohibited)',
    'Tennis ball cricket only; hard leather balls not allowed',
    'Smoking, alcohol, and gutkha are prohibited on the arena premises',
  ]);

  // Form State - Step 2: Location
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [locality, setLocality] = useState('');
  const [city, setCity] = useState('Bhopal');
  const [state, setState] = useState('Madhya Pradesh');
  const [pincode, setPincode] = useState('462016');
  const [lat, setLat] = useState(23.2599);
  const [lng, setLng] = useState(77.4126);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);

  // Form State - Step 3: Courts
  const [courts, setCourts] = useState<CourtForm[]>([
    {
      name: 'Court 1 (Main Pitch)',
      sport: 'FOOTBALL',
      sizeLabel: '5-a-side (80ft x 50ft)',
      surface: 'FIFA Pro Synthetic Turf',
      capacity: 10,
      slotDurationMinutes: 60,
      openTime: '06:00',
      closeTime: '23:00',
      hourlyPriceRupees: 1200,
    },
  ]);

  // Form State - Step 4: Policy & Photos
  const [policyPreset, setPolicyPreset] = useState<'STANDARD' | 'FLEXIBLE' | 'STRICT'>('STANDARD');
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
    setIsDetectingLocation(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        const detectedLat = Number(pos.coords.latitude.toFixed(4));
        const detectedLng = Number(pos.coords.longitude.toFixed(4));
        if (
          detectedLat >= 6.0 &&
          detectedLat <= 38.0 &&
          detectedLng >= 68.0 &&
          detectedLng <= 98.0
        ) {
          setLat(detectedLat);
          setLng(detectedLng);
          toast.success(`Location detected: ${detectedLat}, ${detectedLng}`);
        } else {
          toast.warning('Detected coordinates fall outside India. Please verify manually.');
        }
        setIsDetectingLocation(false);
      },
      err => {
        toast.error(`Could not detect location: ${err.message}`);
        setIsDetectingLocation(false);
      },
      { timeout: 10000 },
    );
  };

  const handleCitySelect = (cityName: string) => {
    const found = POPULAR_CITIES.find(c => c.city === cityName);
    if (found) {
      setCity(found.city);
      setState(found.state);
      setLat(found.lat);
      setLng(found.lng);
    } else {
      setCity(cityName);
    }
  };

  // Court helpers
  const handleAddCourt = () => {
    const nextIdx = courts.length + 1;
    setCourts([
      ...courts,
      {
        name: `Court ${nextIdx} (Arena)`,
        sport: selectedSports[0] || 'CRICKET',
        sizeLabel: 'Box Cricket (70ft x 45ft)',
        surface: 'Artificial Turf 40mm',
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

  const handleUpdateCourt = <K extends keyof CourtForm>(
    index: number,
    field: K,
    value: CourtForm[K],
  ) => {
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

  const handleRemovePhoto = (index: number) => {
    setPhotoUrls(photoUrls.filter((_, i) => i !== index));
  };

  const handleAddPresetPhoto = (presetUrl: string) => {
    if (photoUrls.includes(presetUrl)) {
      toast.info('Photo already in your gallery.');
      return;
    }
    setPhotoUrls([...photoUrls, presetUrl]);
    toast.success('Sample photo added to gallery.');
  };

  // Step Validation
  const validateStep = (currentStep: number): boolean => {
    if (currentStep === 0) {
      if (!name.trim()) {
        toast.error('Please enter the venue/turf name.');
        return false;
      }
      if (description.trim().length < 50) {
        toast.error('Description must be at least 50 characters for marketplace listing approval.');
        return false;
      }
      if (selectedSports.length === 0) {
        toast.error('Please select at least one sport.');
        return false;
      }
      return true;
    }

    if (currentStep === 1) {
      if (!line1.trim() && !locality.trim()) {
        toast.error('Please enter the street address or locality.');
        return false;
      }
      if (!city.trim()) {
        toast.error('Please select or specify the city.');
        return false;
      }
      if (!pincode.trim() || pincode.length !== 6) {
        toast.error('Please enter a valid 6-digit Indian PIN code.');
        return false;
      }
      if (lat < 6.0 || lat > 38.0 || lng < 68.0 || lng > 98.0) {
        toast.error('Coordinates must fall within India (Latitude: 6-38, Longitude: 68-98).');
        return false;
      }
      return true;
    }

    if (currentStep === 2) {
      if (courts.length === 0) {
        toast.error('At least one ground court must be created.');
        return false;
      }
      for (const [idx, c] of courts.entries()) {
        if (!c.name.trim()) {
          toast.error(`Please name Court #${idx + 1}.`);
          return false;
        }
        if (!c.hourlyPriceRupees || c.hourlyPriceRupees < 100) {
          toast.error(`Court #${idx + 1} hourly price must be at least ₹100.`);
          return false;
        }
      }
      return true;
    }

    if (currentStep === 3) {
      if (photoUrls.length < 3) {
        toast.error('At least 3 high-resolution photos are required for listing approval.');
        return false;
      }
      return true;
    }

    return true;
  };

  const handleNext = () => {
    if (!validateStep(stepIndex)) return;
    setStepIndex(prev => Math.min(steps.length - 1, prev + 1));
  };

  const handleBack = () => {
    setStepIndex(prev => Math.max(0, prev - 1));
  };

  // Final Registration & Go-Live Submission
  const handleSubmitTurf = async (autoSubmitForReview = true) => {
    setIsSubmitting(true);

    try {
      // 1. Build cancellation tiers
      const tiers =
        policyPreset === 'FLEXIBLE'
          ? [
              { hoursBeforeStart: 2, refundPercent: 75 },
              { hoursBeforeStart: 12, refundPercent: 100 },
            ]
          : policyPreset === 'STRICT'
            ? [{ hoursBeforeStart: 24, refundPercent: 50 }]
            : [
                { hoursBeforeStart: 6, refundPercent: 50 },
                { hoursBeforeStart: 24, refundPercent: 100 },
              ];

      // 2. Create Venue
      const venuePayload = {
        name: name.trim(),
        description: description.trim(),
        sports: selectedSports,
        amenities: selectedAmenities,
        photos: photoUrls,
        address: {
          line1: line1.trim() || locality.trim(),
          line2: line2.trim() || undefined,
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
        },
        location: {
          lat,
          lng,
        },
        contact: contactPhone.trim(),
        rules,
        cancellationPolicy: {
          tiers,
        },
        timezone: 'Asia/Kolkata',
      };

      toast.info('Step 1/4: Registering venue facility...');
      const createdVenue = await client.owner.createVenue(venuePayload);
      const venueId = createdVenue?._id || createdVenue?.id;

      if (!venueId) {
        throw new Error('Failed to retrieve ID for registered venue.');
      }

      // 3. Create Courts (Grounds)
      for (const court of courts) {
        toast.info(`Step 2/4: Creating ${court.name}...`);
        // Build 7-day operating hours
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
          capacity: court.capacity || 10,
          slotDurationMinutes: court.slotDurationMinutes,
          operatingHours,
          minBookingSlots: 1,
          maxBookingSlots: 4,
        };

        const createdGround = await client.owner.createGround(venueId, groundPayload);
        const groundId = createdGround?._id || createdGround?.id;

        // 4. Create Baseline 60-day Pricing Rule (all money in integer paise!)
        if (groundId) {
          toast.info(`Step 3/4: Configuring price rates for ${court.name}...`);
          const pricePaise = Math.round(court.hourlyPriceRupees * 100);

          await client.owner.createPricingRule(groundId, {
            name: `${court.name} Standard Rate`,
            dayType: 'ALL',
            startTime: court.openTime,
            endTime: court.closeTime,
            pricePaise,
          });
        }
      }

      // 5. Submit for Review if requested
      if (autoSubmitForReview) {
        toast.info('Step 4/4: Submitting venue for live marketplace moderation...');
        try {
          await client.owner.submitVenueForReview(venueId);
          toast.success('🎉 Turf registered and submitted for live marketplace approval!');
        } catch (submitErr: unknown) {
          // If preconditions (like KYC) are not ready yet, keep in DRAFT gracefully
          toast.warning(
            `Venue created as DRAFT: ${(submitErr as Error).message || 'Complete tenant KYC to submit for live booking.'}`,
          );
        }
      } else {
        toast.success('Venue successfully created in DRAFT status.');
      }

      router.push('/owner/venues');
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to complete turf registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-5xl space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <Link href="/owner" className="hover:underline">
              Owner
            </Link>
            <span>/</span>
            <Link href="/owner/venues" className="hover:underline">
              Venues
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium">New Turf Registration</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground flex items-center gap-2.5">
            <Building2 className="w-7 h-7 text-primary" />
            <span>Register New Sports Turf Facility</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Complete the 5-step registration wizard to list your sports arena, pitches, operating
            hours, and slot pricing.
          </p>
        </div>

        <Link href="/owner/venues">
          <Button variant="outline" size="sm" className="h-9">
            Cancel & Return
          </Button>
        </Link>
      </div>

      {/* Progress Stepper */}
      <div className="p-4 rounded-2xl bg-card border border-border shadow-xs">
        <Stepper
          steps={steps}
          currentStepIndex={stepIndex}
          onStepClick={idx => {
            if (idx < stepIndex) setStepIndex(idx);
          }}
        />
      </div>

      {/* ================= STEP 1: FACILITY PROFILE ================= */}
      {stepIndex === 0 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              <span>Step 1: Facility Profile & Identity</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Define the branding, sports categories, and spectator amenities for your sports hub.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Turf / Arena Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Bhopal Striker Arena, Malwa Box Cricket Turf"
                value={name}
                onChange={e => setName(e.target.value)}
                className="h-11"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-bold text-foreground">
                  Facility Description <span className="text-destructive">*</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${description.length < 50 ? 'text-destructive font-bold' : 'text-muted-foreground'}`}
                >
                  {description.length} / 50 min chars
                </span>
              </div>
              <Textarea
                rows={3}
                placeholder="Describe your sports ground, pitch quality, spectator seating, floodlight specifications, and amenities..."
                value={description}
                onChange={e => setDescription(e.target.value)}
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
              <p className="text-[11px] text-muted-foreground mt-1">
                Must be at least 50 characters for marketplace quality approval.
              </p>
            </div>

            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Direct Turf Phone / WhatsApp Contact <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="+919876543210"
                value={contactPhone}
                onChange={e => setContactPhone(e.target.value)}
                className="h-11 font-mono"
              />
            </div>

            {/* Sports Selector */}
            <div>
              <label className="text-xs font-bold text-foreground block mb-2">
                Supported Sports Categories <span className="text-destructive">*</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {AVAILABLE_SPORTS.map(sp => {
                  const isSelected = selectedSports.includes(sp.id);
                  return (
                    <button
                      type="button"
                      key={sp.id}
                      onClick={() => {
                        if (isSelected) {
                          if (selectedSports.length > 1) {
                            setSelectedSports(selectedSports.filter(s => s !== sp.id));
                          }
                        } else {
                          setSelectedSports([...selectedSports, sp.id]);
                        }
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all border ${
                        isSelected
                          ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                          : 'bg-muted/30 text-muted-foreground border-border hover:border-foreground/30'
                      }`}
                    >
                      {sp.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Amenities Selector */}
            <div>
              <label className="text-xs font-bold text-foreground block mb-2">
                Facility Amenities
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {AVAILABLE_AMENITIES.map(am => {
                  const isChecked = selectedAmenities.includes(am);
                  return (
                    <label
                      key={am}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                        isChecked
                          ? 'border-primary/50 bg-primary/5 text-foreground font-semibold'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted/20'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          if (isChecked) {
                            setSelectedAmenities(selectedAmenities.filter(a => a !== am));
                          } else {
                            setSelectedAmenities([...selectedAmenities, am]);
                          }
                        }}
                        className="rounded text-primary focus:ring-primary w-3.5 h-3.5"
                      />
                      <span className="capitalize">{am.toLowerCase().replace(/_/g, ' ')}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Arena Rules */}
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Turf Ground Rules
              </label>
              <div className="flex gap-2 mb-2">
                <Input
                  placeholder="e.g. Non-marking shoes only, Outside food prohibited"
                  value={customRule}
                  onChange={e => setCustomRule(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (customRule.trim()) {
                        setRules([...rules, customRule.trim()]);
                        setCustomRule('');
                      }
                    }
                  }}
                  className="h-10"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    if (customRule.trim()) {
                      setRules([...rules, customRule.trim()]);
                      setCustomRule('');
                    }
                  }}
                >
                  Add Rule
                </Button>
              </div>

              <div className="space-y-1.5">
                {rules.map((rule, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-xs p-2 rounded-lg bg-muted/30 border border-border"
                  >
                    <span className="text-foreground">· {rule}</span>
                    <button
                      type="button"
                      onClick={() => setRules(rules.filter((_, i) => i !== idx))}
                      className="text-muted-foreground hover:text-destructive p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-border">
            <Button onClick={handleNext} className="gap-2">
              Next: Location & GPS <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* ================= STEP 2: LOCATION & GPS ================= */}
      {stepIndex === 1 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <MapPin className="w-5 h-5 text-primary" />
              <span>Step 2: Location & Geo-Coordinates</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Accurate coordinates allow players to calculate driving distance and find your turf on
              Google Maps.
            </p>
          </div>

          <div className="space-y-4">
            {/* Quick City Presets */}
            <div>
              <label className="text-xs font-bold text-foreground block mb-2">Select City</label>
              <div className="flex flex-wrap gap-2">
                {POPULAR_CITIES.map(c => (
                  <button
                    type="button"
                    key={c.city}
                    onClick={() => handleCitySelect(c.city)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                      city === c.city
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-muted/30 text-muted-foreground border-border hover:border-foreground/30'
                    }`}
                  >
                    {c.city}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Locality / Landmark <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="e.g. Arera Colony, Vijay Nagar, Kolar Road"
                  value={locality}
                  onChange={e => setLocality(e.target.value)}
                  className="h-11"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Street Address Line 1 <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="e.g. Plot 14, Opposite Police Ground"
                  value={line1}
                  onChange={e => setLine1(e.target.value)}
                  className="h-11"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Address Line 2 (Optional)
                </label>
                <Input
                  placeholder="e.g. Near 10 No. Market"
                  value={line2}
                  onChange={e => setLine2(e.target.value)}
                  className="h-11"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  PIN Code <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="462016"
                  maxLength={6}
                  value={pincode}
                  onChange={e => setPincode(e.target.value)}
                  className="h-11 font-mono"
                />
              </div>
            </div>

            {/* GPS Coordinates Section */}
            <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <LocateFixed className="w-4 h-4 text-primary" />
                    <span>Exact Geographical Coordinates</span>
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Required for GPS distance calculation and maps routing.
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleDetectLocation}
                  disabled={isDetectingLocation}
                  className="h-8 text-xs gap-1.5"
                >
                  <LocateFixed className="w-3.5 h-3.5 text-primary" />
                  <span>{isDetectingLocation ? 'Detecting...' : 'Detect My Location'}</span>
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                    Latitude (6.0 to 38.0)
                  </label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={lat}
                    onChange={e => setLat(parseFloat(e.target.value) || 0)}
                    className="h-10 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                    Longitude (68.0 to 98.0)
                  </label>
                  <Input
                    type="number"
                    step="0.0001"
                    value={lng}
                    onChange={e => setLng(parseFloat(e.target.value) || 0)}
                    className="h-10 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-border">
            <Button variant="ghost" onClick={handleBack} className="gap-2">
              <ArrowLeft className="w-4 h-4" /> Back
            </Button>
            <Button onClick={handleNext} className="gap-2">
              Next: Courts & Grounds <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* ================= STEP 3: COURTS & GROUNDS ================= */}
      {stepIndex === 2 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Layers className="w-5 h-5 text-primary" />
                <span>Step 3: Pitches, Courts & Slot Pricing</span>
              </h2>
              <p className="text-xs text-muted-foreground">
                Configure courts under this turf facility. Each court generates its own real-time
                booking calendar.
              </p>
            </div>

            <Button
              type="button"
              onClick={handleAddCourt}
              size="sm"
              variant="outline"
              className="gap-1.5 h-9"
            >
              <Plus className="w-4 h-4 text-primary" /> Add Another Court
            </Button>
          </div>

          <div className="space-y-6">
            {courts.map((court, idx) => (
              <div
                key={idx}
                className="p-5 rounded-2xl bg-card border-2 border-border/80 shadow-xs space-y-4 relative"
              >
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <h3 className="font-bold text-sm text-foreground">Court Configuration</h3>
                  </div>

                  {courts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCourt(idx)}
                      className="text-muted-foreground hover:text-destructive text-xs flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove Court
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-foreground block mb-1">Court Name *</label>
                    <Input
                      placeholder="e.g. Court A (Football 5-a-side)"
                      value={court.name}
                      onChange={e => handleUpdateCourt(idx, 'name', e.target.value)}
                      className="h-10 text-xs"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-foreground block mb-1">Sport Type *</label>
                    <select
                      value={court.sport}
                      onChange={e => handleUpdateCourt(idx, 'sport', e.target.value)}
                      className="w-full h-10 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus:ring-2 focus:ring-primary focus:outline-none"
                    >
                      {AVAILABLE_SPORTS.map(sp => (
                        <option key={sp.id} value={sp.id}>
                          {sp.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-foreground block mb-1">
                      Pitch Size / Dimensions
                    </label>
                    <Input
                      placeholder="e.g. 5-a-side (80ft x 50ft)"
                      value={court.sizeLabel}
                      onChange={e => handleUpdateCourt(idx, 'sizeLabel', e.target.value)}
                      className="h-10 text-xs"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-foreground block mb-1">Surface Type</label>
                    <Input
                      placeholder="e.g. FIFA Pro Synthetic Turf"
                      value={court.surface}
                      onChange={e => handleUpdateCourt(idx, 'surface', e.target.value)}
                      className="h-10 text-xs"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-foreground block mb-1">Slot Duration</label>
                    <select
                      value={court.slotDurationMinutes}
                      onChange={e =>
                        handleUpdateCourt(
                          idx,
                          'slotDurationMinutes',
                          (parseInt(e.target.value, 10) || 60) as 30 | 60 | 90 | 120,
                        )
                      }
                      className="w-full h-10 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus:ring-2 focus:ring-primary focus:outline-none"
                    >
                      <option value={30}>30 Minutes</option>
                      <option value={60}>60 Minutes (Standard 1 Hour)</option>
                      <option value={90}>90 Minutes</option>
                      <option value={120}>120 Minutes (2 Hours)</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-foreground block mb-1">
                      Hourly Rate (₹) *
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-muted-foreground text-xs font-bold">
                        ₹
                      </span>
                      <Input
                        type="number"
                        step="50"
                        placeholder="1200"
                        value={court.hourlyPriceRupees}
                        onChange={e =>
                          handleUpdateCourt(
                            idx,
                            'hourlyPriceRupees',
                            parseInt(e.target.value, 10) || 0,
                          )
                        }
                        className="h-10 pl-7 text-xs font-mono font-bold"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Daily Opening Time
                    </label>
                    <Input
                      type="time"
                      value={court.openTime}
                      onChange={e => handleUpdateCourt(idx, 'openTime', e.target.value)}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                      Daily Closing Time
                    </label>
                    <Input
                      type="time"
                      value={court.closeTime}
                      onChange={e => handleUpdateCourt(idx, 'closeTime', e.target.value)}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-between pt-4 border-t border-border">
            <Button variant="ghost" onClick={handleBack} className="gap-2">
              <ArrowLeft className="w-4 h-4" /> Back
            </Button>
            <Button onClick={handleNext} className="gap-2">
              Next: Policy & Photos <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* ================= STEP 4: POLICY & PHOTOS ================= */}
      {stepIndex === 3 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Camera className="w-5 h-5 text-primary" />
              <span>Step 4: Cancellation Policy & Photo Gallery</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Configure player refund rules and showcase your turf facilities with high-quality
              photos.
            </p>
          </div>

          {/* Cancellation Policy Presets */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-foreground block">
              Cancellation & Refund Policy Preset
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'STANDARD',
                  label: 'Standard (Recommended)',
                  desc: '100% refund up to 24h before; 50% refund between 6h and 24h; 0% within 6h.',
                },
                {
                  id: 'FLEXIBLE',
                  label: 'Flexible',
                  desc: '100% refund up to 12h before; 75% refund between 2h and 12h; 0% within 2h.',
                },
                {
                  id: 'STRICT',
                  label: 'Strict',
                  desc: '50% refund up to 24h before; No refunds within 24h of match time.',
                },
              ].map(p => (
                <div
                  key={p.id}
                  onClick={() => setPolicyPreset(p.id as 'STANDARD' | 'FLEXIBLE' | 'STRICT')}
                  className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                    policyPreset === p.id
                      ? 'border-primary bg-primary/5 text-foreground shadow-xs'
                      : 'border-border bg-card text-muted-foreground hover:border-foreground/30'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-foreground">{p.label}</span>
                    {policyPreset === p.id && (
                      <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">{p.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Photos Section */}
          <div className="space-y-4 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <div>
                <label className="text-xs font-bold text-foreground block">
                  Turf Photo Gallery ({photoUrls.length} uploaded){' '}
                  <span className="text-destructive">*</span>
                </label>
                <p className="text-[11px] text-muted-foreground">
                  Minimum 3 high-resolution photos are strictly required for live marketplace
                  approval.
                </p>
              </div>

              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                  photoUrls.length >= 3
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                }`}
              >
                {photoUrls.length >= 3
                  ? '✓ 3+ photos verified'
                  : `Requires ${3 - photoUrls.length} more`}
              </span>
            </div>

            {/* Photo URL Input */}
            <div className="flex gap-2">
              <Input
                placeholder="Paste public image URL (https://...)"
                value={newPhotoUrl}
                onChange={e => setNewPhotoUrl(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPhoto();
                  }
                }}
                className="h-10 text-xs"
              />
              <Button
                type="button"
                onClick={handleAddPhoto}
                variant="outline"
                className="h-10 text-xs"
              >
                Add Photo
              </Button>
            </div>

            {/* Quick Sample Presets */}
            <div>
              <span className="text-[11px] font-bold text-muted-foreground block mb-2">
                Or add curated arena photos with 1-click:
              </span>
              <div className="flex flex-wrap gap-2">
                {PRESET_PHOTOS.map((pr, i) => (
                  <button
                    type="button"
                    key={i}
                    onClick={() => handleAddPresetPhoto(pr.url)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-muted/40 border border-border text-foreground hover:bg-muted font-medium transition-colors"
                  >
                    + {pr.title}
                  </button>
                ))}
              </div>
            </div>

            {/* Photo Thumbnails Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2">
              {photoUrls.map((url, idx) => (
                <div
                  key={idx}
                  className="group relative rounded-xl overflow-hidden border border-border aspect-video bg-muted/30"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                  {idx === 0 && (
                    <span className="absolute top-1.5 left-1.5 bg-black/70 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                      Cover Photo
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(idx)}
                    className="absolute top-1.5 right-1.5 p-1 rounded-md bg-destructive text-destructive-foreground opacity-90 hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-border">
            <Button variant="ghost" onClick={handleBack} className="gap-2">
              <ArrowLeft className="w-4 h-4" /> Back
            </Button>
            <Button onClick={handleNext} className="gap-2">
              Next: Review & Go-Live <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* ================= STEP 5: REVIEW & GO-LIVE SUBMIT ================= */}
      {stepIndex === 4 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>Step 5: Review & Submit for Live Approval</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Review your turf registration details before submitting. Once submitted, it enters the
              Admin Moderation Queue.
            </p>
          </div>

          {/* Player Marketplace Preview Card */}
          <div className="p-6 rounded-2xl bg-card border-2 border-primary/20 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                  Marketplace Preview
                </span>
                <h3 className="text-xl font-black text-foreground mt-0.5">{name}</h3>
                <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  <span>
                    {locality || line1}, {city}, {state} - {pincode}
                  </span>
                </p>
              </div>

              <Badge variant="outline" className="text-xs font-bold py-1 px-3">
                {courts.length} Active Court{courts.length !== 1 ? 's' : ''}
              </Badge>
            </div>

            <p className="text-xs text-foreground/80 leading-relaxed bg-muted/20 p-3 rounded-xl border border-border">
              <FormattedText text={description} />
            </p>

            <div className="flex flex-wrap gap-1.5">
              {selectedSports.map(sp => (
                <Badge key={sp} variant="secondary" className="text-[11px] font-semibold">
                  {sp}
                </Badge>
              ))}
            </div>

            {/* Courts Table */}
            <div className="border border-border rounded-xl overflow-hidden text-xs">
              <div className="grid grid-cols-4 bg-muted/40 p-2.5 font-bold text-foreground">
                <span>Court Name</span>
                <span>Sport / Size</span>
                <span>Hours</span>
                <span className="text-right">Hourly Rate</span>
              </div>
              {courts.map((c, i) => (
                <div key={i} className="grid grid-cols-4 p-2.5 border-t border-border items-center">
                  <span className="font-semibold text-foreground">{c.name}</span>
                  <span className="text-muted-foreground">
                    {c.sport} ({c.sizeLabel})
                  </span>
                  <span className="text-muted-foreground font-mono">
                    {c.openTime} - {c.closeTime}
                  </span>
                  <span className="text-right font-mono font-bold text-foreground">
                    ₹{c.hourlyPriceRupees.toLocaleString('en-IN')}/hr
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Statutory 2.5% Fee Disclosure */}
          <div className="p-4 rounded-2xl bg-muted/30 border border-border flex items-start gap-3 text-xs">
            <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-bold text-foreground block">
                Zero Monthly Subscription · Transparent 2.5% Platform Fee
              </span>
              <p className="text-muted-foreground leading-relaxed text-[11px]">
                In accordance with Turf Host operating terms, you pay a flat 2.5% platform fee (250
                bps) only on completed online player bookings. Direct payouts are automatically
                disbursed via Razorpay Route.
              </p>
            </div>
          </div>

          {/* Precondition Checklist Verification */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-foreground">Go-Live Readiness Checklist</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>Description at least 50 characters</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>Valid coordinates within India</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>{courts.length} court(s) with 60-day baseline pricing</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span>{photoUrls.length} photos uploaded (3+ required)</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-4 border-t border-border">
            <Button variant="ghost" onClick={handleBack} disabled={isSubmitting} className="gap-2">
              <ArrowLeft className="w-4 h-4" /> Back to Edit
            </Button>

            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                onClick={() => handleSubmitTurf(false)}
                disabled={isSubmitting}
              >
                Save as Draft
              </Button>

              <Button
                onClick={() => handleSubmitTurf(true)}
                disabled={isSubmitting}
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {isSubmitting ? 'Registering & Submitting...' : 'Submit for Live Approval'}
                <Sparkles className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
