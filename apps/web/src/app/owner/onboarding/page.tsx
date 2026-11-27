'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Landmark,
  FileCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Stepper } from '@/components/ui/Stepper';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from 'sonner';

export default function OwnerOnboardingPage() {
  const { currentTenantId, setCurrentTenantId } = useAuth();
  const client = getBrowserApiClient();

  const [stepIndex, setStepIndex] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Step 1: Business Profile
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState<
    'PROPRIETORSHIP' | 'LLP' | 'PRIVATE_LIMITED' | 'INDIVIDUAL'
  >('PROPRIETORSHIP');
  const [contactPhone, setContactPhone] = useState('+919876543210');
  const [contactEmail, setContactEmail] = useState('contact@turfbusiness.in');
  const [city, setCity] = useState('Bhopal');
  const [state, setState] = useState('Madhya Pradesh');
  const [line1, setLine1] = useState('14 Arera Colony, E-Sector');
  const [pincode, setPincode] = useState('462016');
  const [acceptTerms, setAcceptTerms] = useState(true);

  // Step 2: Bank Account & KYC
  const [pan, setPan] = useState('ABCDE1234F');
  const [gstin, setGstin] = useState('');
  const [accountNumber, setAccountNumber] = useState('919876543210');
  const [ifsc, setIfsc] = useState('HDFC0000317');
  const [beneficiaryName, setBeneficiaryName] = useState('Turf Sports Arena');
  const [stakeholderName, setStakeholderName] = useState('Rahul Verma');
  const [stakeholderEmail, setStakeholderEmail] = useState('rahul@turfbusiness.in');
  const [stakeholderPhone, setStakeholderPhone] = useState('+919876543210');

  // Query tenant status if tenantId exists
  const { data: tenantProfile, refetch: refetchTenant } = useQuery({
    queryKey: ['owner-tenant-profile', currentTenantId],
    queryFn: async () => {
      try {
        return await client.owner.getTenantProfile();
      } catch {
        return null;
      }
    },
    enabled: Boolean(currentTenantId),
  });

  const steps = [
    { id: 'business', title: '1. Business Entity', description: 'Legal registration & contact' },
    { id: 'kyc', title: '2. Payouts & KYC', description: 'Bank account & PAN verification' },
    { id: 'complete', title: '3. Readiness Status', description: 'Ready to add turfs' },
  ];

  // Handler Step 1: Register Tenant
  const handleRegisterBusiness = async () => {
    if (!businessName.trim()) {
      toast.error('Please enter your business/firm name.');
      return;
    }
    if (!contactPhone.startsWith('+91') || contactPhone.length !== 13) {
      toast.error('Please enter a valid Indian mobile number with +91.');
      return;
    }
    if (!acceptTerms) {
      toast.error('You must accept the terms of service and 2.5% platform commission.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        businessName: businessName.trim(),
        businessType,
        contactPhone: contactPhone.trim(),
        contactEmail: contactEmail.trim().toLowerCase(),
        city: city.trim(),
        state: state.trim(),
        line1: line1.trim(),
        pincode: pincode.trim(),
        acceptTerms: true,
        termsVersion: '1.0',
      };

      const res = await client.owner.registerTenant(payload);
      const newTenantId = res?._id || res?.id || res?.tenant?._id;

      if (newTenantId) {
        sessionStorage.setItem('turfhub_active_tenant', newTenantId);
        setCurrentTenantId(newTenantId);
      }

      toast.success('Business entity registered successfully!');
      setStepIndex(1);
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to register business entity.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handler Step 2: Submit KYC
  const handleSubmitKyc = async () => {
    if (!pan || pan.length !== 10) {
      toast.error('Please enter a valid 10-character PAN.');
      return;
    }
    if (!accountNumber || accountNumber.length < 9) {
      toast.error('Please enter a valid bank account number.');
      return;
    }
    if (!ifsc || ifsc.length !== 11) {
      toast.error('Please enter an 11-character Indian IFSC code.');
      return;
    }

    setIsSubmitting(true);
    try {
      const kycPayload = {
        pan: pan.trim().toUpperCase(),
        gstin: gstin.trim().toUpperCase() || undefined,
        businessName: businessName || tenantProfile?.businessName || 'Sports Arena',
        address: {
          line1,
          city,
          state,
          pincode,
        },
        bank: {
          accountNumber: accountNumber.trim(),
          ifsc: ifsc.trim().toUpperCase(),
          beneficiaryName: beneficiaryName.trim(),
        },
        stakeholder: {
          name: stakeholderName.trim(),
          email: stakeholderEmail.trim().toLowerCase(),
          phone: stakeholderPhone.trim(),
          pan: pan.trim().toUpperCase(),
        },
      };

      await client.owner.submitKyc(kycPayload);
      toast.success('KYC and settlement account connected successfully!');
      setStepIndex(2);
      refetchTenant();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'Failed to submit KYC details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-4xl space-y-8">
      {/* Header */}
      <div className="border-b border-border pb-6">
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
          <Link href="/owner" className="hover:underline">
            Owner Portal
          </Link>
          <span>/</span>
          <span className="text-foreground font-medium">Turf Onboarding & KYC</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground flex items-center gap-2.5">
          <ShieldCheck className="w-7 h-7 text-primary" />
          <span>Turf Operator Onboarding & KYC</span>
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Complete business verification and link your settlement bank account to receive automated
          payouts for online bookings.
        </p>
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

      {/* STEP 1: BUSINESS REGISTRATION */}
      {stepIndex === 0 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              <span>Step 1: Business Profile & Registration</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Provide legal entity credentials and contact information for your sports facility
              enterprise.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-foreground block mb-1">
                Commercial Business / Facility Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Apex Sports Arena LLP"
                value={businessName}
                onChange={e => setBusinessName(e.target.value)}
                className="h-11"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Business Entity Type <span className="text-destructive">*</span>
                </label>
                <select
                  value={businessType}
                  onChange={e =>
                    setBusinessType(
                      e.target.value as 'PROPRIETORSHIP' | 'LLP' | 'PRIVATE_LIMITED' | 'INDIVIDUAL',
                    )
                  }
                  className="w-full h-11 rounded-lg border border-border bg-background px-3 text-xs text-foreground focus:ring-2 focus:ring-primary focus:outline-none"
                >
                  <option value="PROPRIETORSHIP">Sole Proprietorship</option>
                  <option value="LLP">Limited Liability Partnership (LLP)</option>
                  <option value="PRIVATE_LIMITED">Private Limited Company</option>
                  <option value="INDIVIDUAL">Individual Turf Operator</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Registered Mobile Number <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="+919876543210"
                  value={contactPhone}
                  onChange={e => setContactPhone(e.target.value)}
                  className="h-11 font-mono text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Official Contact Email <span className="text-destructive">*</span>
                </label>
                <Input
                  type="email"
                  placeholder="contact@turfbusiness.in"
                  value={contactEmail}
                  onChange={e => setContactEmail(e.target.value)}
                  className="h-11 text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Operating City <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="Bhopal"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  className="h-11 text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Facility Address Line <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="14 Arera Colony, E-Sector"
                  value={line1}
                  onChange={e => setLine1(e.target.value)}
                  className="h-11 text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  State <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="Madhya Pradesh"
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
                  placeholder="462016"
                  maxLength={6}
                  value={pincode}
                  onChange={e => setPincode(e.target.value)}
                  className="h-11 font-mono text-xs"
                />
              </div>
            </div>

            {/* Mandatory Terms & Fee Agreement */}
            <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="acceptTerms"
                  checked={acceptTerms}
                  onChange={e => setAcceptTerms(e.target.checked)}
                  className="mt-1 rounded text-primary focus:ring-primary w-4 h-4"
                />
                <label
                  htmlFor="acceptTerms"
                  className="text-xs text-foreground cursor-pointer leading-relaxed"
                >
                  <span className="font-bold">
                    I accept Turf Host terms and standard commission agreement.
                  </span>
                  <span className="text-muted-foreground block text-[11px] mt-0.5">
                    A flat 2.5% platform fee (250 basis points) applies exclusively on completed
                    online player bookings. There are zero upfront setup fees, zero monthly
                    subscription costs, and no hidden charges.
                  </span>
                </label>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-border">
            <Button
              onClick={handleRegisterBusiness}
              disabled={isSubmitting}
              className="gap-2 font-bold"
            >
              {isSubmitting ? 'Registering...' : 'Continue to Bank & KYC'}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 2: BANK ACCOUNT & KYC */}
      {stepIndex === 1 && (
        <Card className="p-6 sm:p-8 rounded-3xl space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Landmark className="w-5 h-5 text-primary" />
              <span>Step 2: Bank Account & Settlement Credentials</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Linked via Razorpay Route to receive automatic direct payouts for player bookings.
            </p>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Business / Individual PAN <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="AAAPA1234A"
                  maxLength={10}
                  value={pan}
                  onChange={e => setPan(e.target.value.toUpperCase())}
                  className="h-11 font-mono uppercase text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  GSTIN (Optional for unregistered entities)
                </label>
                <Input
                  placeholder="29AAAPA1234A1Z5"
                  maxLength={15}
                  value={gstin}
                  onChange={e => setGstin(e.target.value.toUpperCase())}
                  className="h-11 font-mono uppercase text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Settlement Bank Account Number <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="919876543210"
                  value={accountNumber}
                  onChange={e => setAccountNumber(e.target.value)}
                  className="h-11 font-mono text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Bank IFSC Code <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="HDFC0000317"
                  maxLength={11}
                  value={ifsc}
                  onChange={e => setIfsc(e.target.value.toUpperCase())}
                  className="h-11 font-mono uppercase text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-foreground block mb-1">
                  Account Beneficiary Name (As per Bank Records){' '}
                  <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="Apex Sports Arena"
                  value={beneficiaryName}
                  onChange={e => setBeneficiaryName(e.target.value)}
                  className="h-11 text-xs"
                />
              </div>
            </div>

            {/* Stakeholder Details */}
            <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
              <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <FileCheck className="w-4 h-4 text-primary" />
                <span>Authorized Signatory / Representative</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                    Full Name *
                  </label>
                  <Input
                    placeholder="Rahul Verma"
                    value={stakeholderName}
                    onChange={e => setStakeholderName(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                    Email *
                  </label>
                  <Input
                    placeholder="rahul@turfbusiness.in"
                    value={stakeholderEmail}
                    onChange={e => setStakeholderEmail(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground block mb-1">
                    Mobile *
                  </label>
                  <Input
                    placeholder="+919876543210"
                    value={stakeholderPhone}
                    onChange={e => setStakeholderPhone(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-border">
            <Button variant="ghost" onClick={() => setStepIndex(0)}>
              Back
            </Button>
            <Button
              onClick={handleSubmitKyc}
              disabled={isSubmitting}
              className="gap-2 font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {isSubmitting ? 'Submitting KYC...' : 'Verify & Connect Bank Account'}
              <ShieldCheck className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 3: READINESS & READY TO ADD TURFS */}
      {stepIndex === 2 && (
        <Card className="p-8 text-center rounded-3xl space-y-6 max-w-xl mx-auto shadow-sm">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-10 h-10" />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-black text-foreground">Onboarding Completed!</h2>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Your business entity and Razorpay Route settlement bank account are connected. You can
              now register sports facilities and list pitches for online booking.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-muted/30 border border-border text-left space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Entity Status:</span>
              <Badge variant="success">ACTIVE</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Payout Account:</span>
              <span className="font-mono font-bold text-foreground">
                •••• {accountNumber.slice(-4) || '3210'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Platform Fee:</span>
              <span className="font-bold text-foreground">2.5% (250 bps)</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <Link href="/owner/venues/new">
              <Button
                size="lg"
                className="w-full sm:w-auto gap-2 font-bold bg-primary text-primary-foreground"
              >
                <Sparkles className="w-4 h-4" />
                <span>Register Your First Turf</span>
              </Button>
            </Link>

            <Link href="/owner/venues">
              <Button variant="outline" size="lg" className="w-full sm:w-auto">
                Go to Venues Dashboard
              </Button>
            </Link>
          </div>
        </Card>
      )}
    </div>
  );
}
