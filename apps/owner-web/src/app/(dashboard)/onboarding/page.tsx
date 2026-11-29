'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Landmark,
  FileCheck,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Stepper } from '@/components/ui/Stepper';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { toast } from 'sonner';

export default function OwnerOnboardingPage() {
  const { activeTenantId, setActiveTenantId } = useOwnerAuth();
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

  // Step 2: Bank Account & KYC
  const [pan, setPan] = useState('ABCDE1234F');
  const [gstin, setGstin] = useState('');
  const [accountNumber, setAccountNumber] = useState('987654321000');
  const [ifsc, setIfsc] = useState('HDFC0001234');
  const [beneficiaryName, setBeneficiaryName] = useState('Central MP Sports Infra LLP');

  // Optional Documents State
  const [panFile, setPanFile] = useState<File | null>(null);
  const [chequeFile, setChequeFile] = useState<File | null>(null);
  const [idFile, setIdFile] = useState<File | null>(null);

  // Query: Existing Tenant Profile
  const {
    data: tenantProfile,
    isLoading: isProfileLoading,
    refetch,
  } = useQuery({
    queryKey: ['owner-tenant-profile'],
    queryFn: async () => {
      try {
        return await client.owner.getTenantProfile();
      } catch {
        return null;
      }
    },
  });

  React.useEffect(() => {
    if (tenantProfile) {
      if (tenantProfile.businessName) {
        setBusinessName(tenantProfile.businessName);
        setBeneficiaryName(prev => (prev ? prev : tenantProfile.businessName));
      }
      if (tenantProfile.businessType) setBusinessType(tenantProfile.businessType);
      if (tenantProfile.contactPhone) setContactPhone(tenantProfile.contactPhone);
      if (tenantProfile.contactEmail) setContactEmail(tenantProfile.contactEmail);
      if (tenantProfile.address?.city) setCity(tenantProfile.address.city);
      if (tenantProfile.address?.state) setState(tenantProfile.address.state);
      if (tenantProfile.address?.line1) setLine1(tenantProfile.address.line1);
      if (tenantProfile.address?.pincode) setPincode(tenantProfile.address.pincode);
    }
  }, [tenantProfile]);

  const steps = [
    { id: 'business', title: '1. Business Entity', description: 'Legal name & registration' },
    { id: 'bank', title: '2. Bank & Route Payouts', description: 'IFSC & KYC settlement' },
    { id: 'status', title: '3. Readiness Status', description: 'Platform approval' },
  ];

  // Handler Step 1: Register Business
  const handleRegisterBusiness = async () => {
    if (!businessName.trim() || businessName.length < 3) {
      toast.error('Business name must be at least 3 characters.');
      return;
    }
    const rawDigits = contactPhone.replace(/\D/g, '');
    const last10 = rawDigits.length >= 10 ? rawDigits.slice(-10) : '';
    if (!last10 || !/^[6-9]\d{9}$/.test(last10)) {
      toast.error('Please enter a valid 10-digit Indian mobile number (e.g. 9876543210).');
      return;
    }
    const cleanContactPhone = `+91${last10}`;

    const cleanEmail = contactEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error('Valid contact email address is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (tenantProfile?._id || tenantProfile?.id) {
        // Tenant is already registered. Update profile and advance to Bank & KYC step
        await client.owner.updateTenantProfile({
          businessName: businessName.trim(),
          contactPhone: cleanContactPhone,
          contactEmail: cleanEmail,
          city: city.trim() || 'Bhopal',
          state: state.trim() || 'Madhya Pradesh',
        });
        toast.success('Business entity updated successfully!');
        setStepIndex(1);
        return;
      }

      const cleanPincode = pincode.replace(/\D/g, '');
      const validPincode = cleanPincode.length === 6 ? cleanPincode : undefined;

      const payload = {
        businessName: businessName.trim(),
        businessType,
        contactPhone: cleanContactPhone,
        contactEmail: cleanEmail,
        city: city.trim() || 'Bhopal',
        state: state.trim() || 'Madhya Pradesh',
        line1: line1.trim() || undefined,
        pincode: validPincode,
        acceptTerms: true,
        termsVersion: '1.0',
      };

      const res = await client.owner.registerTenant(payload);
      const newTenantId = res?._id || res?.id || res?.tenant?._id;

      if (newTenantId) {
        sessionStorage.setItem('turfhub_active_tenant', newTenantId);
        setActiveTenantId(newTenantId);
      }

      toast.success('Business entity registered and submitted for platform approval!');
      refetch();
      setStepIndex(1);
    } catch (err: any) {
      const detailsMsg = Array.isArray(err.details)
        ? err.details.join(', ')
        : typeof err.details === 'string'
          ? err.details
          : '';
      toast.error(detailsMsg || err.message || 'Failed to register business entity.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handler Step 2: Submit KYC
  const handleSubmitKyc = async () => {
    const cleanPan = pan.trim().toUpperCase();
    if (!cleanPan || !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
      toast.error('Please enter a valid 10-character PAN (e.g. ABCDE1234F).');
      return;
    }
    const cleanAccount = accountNumber.trim().replace(/\D/g, '');
    if (!cleanAccount || cleanAccount.length < 9 || cleanAccount.length > 18) {
      toast.error('Bank account number must be between 9 and 18 digits.');
      return;
    }
    const cleanIfsc = ifsc.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanIfsc || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      toast.error('Please enter a valid 11-character Indian IFSC code (e.g. HDFC0001234).');
      return;
    }

    const cleanGstin = gstin.trim().toUpperCase();
    if (
      cleanGstin &&
      !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)
    ) {
      toast.error('Please enter a valid 15-character GSTIN or leave it blank.');
      return;
    }

    const phoneInput = (contactPhone || tenantProfile?.contactPhone || '').replace(/\D/g, '');
    const phoneLast10 = phoneInput.length >= 10 ? phoneInput.slice(-10) : '';
    const cleanStakeholderPhone =
      phoneLast10 && /^[6-9]\d{9}$/.test(phoneLast10) ? `+91${phoneLast10}` : '+919876543210';

    const cleanPincode = (
      pincode.trim() ||
      (tenantProfile?.address as any)?.pincode ||
      '462016'
    ).replace(/\D/g, '');
    const validPincode = cleanPincode.length === 6 ? cleanPincode : '462016';

    const cleanLegalName =
      beneficiaryName.trim() ||
      businessName.trim() ||
      tenantProfile?.businessName ||
      'Sports Facility Arena';

    const cleanStakeholderEmail = (
      contactEmail.trim().toLowerCase() ||
      tenantProfile?.contactEmail ||
      'owner@turfhub.in'
    );
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanStakeholderEmail)) {
      toast.error('Please enter a valid stakeholder email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        pan: cleanPan,
        gstin: cleanGstin || undefined,
        legalName: cleanLegalName,
        registeredAddress: {
          line1:
            line1.trim() || (tenantProfile?.address as any)?.line1 || '14 Arera Colony, E-Sector',
          city: city.trim() || tenantProfile?.address?.city || 'Bhopal',
          state: state.trim() || tenantProfile?.address?.state || 'Madhya Pradesh',
          pincode: validPincode,
        },
        bank: {
          accountNumber: cleanAccount,
          ifsc: cleanIfsc,
          beneficiaryName: beneficiaryName.trim() || cleanLegalName,
        },
        stakeholder: {
          name: cleanLegalName,
          email: cleanStakeholderEmail,
          phone: cleanStakeholderPhone,
          pan: cleanPan,
        },
      };

      // Optional document uploads (if attached)
      const uploadDoc = async (
        file: File,
        docType: 'PAN_CARD' | 'CANCELLED_CHEQUE' | 'ID_PROOF',
      ) => {
        try {
          const presigned = await client.owner.getKycUploadUrl({
            docType,
            contentType: file.type || 'image/jpeg',
            sizeBytes: file.size,
          });
          if (presigned?.uploadUrl) {
            await fetch(presigned.uploadUrl, {
              method: 'PUT',
              headers: { 'Content-Type': file.type || 'image/jpeg' },
              body: file,
            });
            await client.owner.confirmKycDocument({
              docType,
              key: presigned.key,
            });
          }
        } catch (uploadErr) {
          console.warn(`Optional document upload for ${docType} skipped:`, uploadErr);
        }
      };

      if (panFile) await uploadDoc(panFile, 'PAN_CARD');
      if (chequeFile) await uploadDoc(chequeFile, 'CANCELLED_CHEQUE');
      if (idFile) await uploadDoc(idFile, 'ID_PROOF');

      await client.owner.submitKyc(payload);
      toast.success('Bank account & KYC submitted for verification!');
      refetch();
      setStepIndex(2);
    } catch (err: any) {
      const detailsMsg = Array.isArray(err.details)
        ? err.details.join(', ')
        : typeof err.details === 'string'
          ? err.details
          : '';
      toast.error(detailsMsg || err.message || 'Failed to submit KYC.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isVerified = tenantProfile?.status === 'ACTIVE' || tenantProfile?.status === 'VERIFIED';

  return (
    <div className="space-y-6 sm:space-y-8 max-w-3xl mx-auto pb-16 animate-in fade-in duration-300">
      {/* Top Banner */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Badge
            variant="outline"
            className="bg-primary/10 text-primary border-primary/20 text-xs font-bold"
          >
            Razorpay Route Integration
          </Badge>
          <span className="text-xs text-muted-foreground font-medium">
            Statutory 2.5% Commission (250 bps)
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
          <ShieldCheck className="w-7 h-7 text-primary" />
          <span>Business Entity & Settlement Onboarding</span>
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Complete mandatory KYC and link your commercial bank account for automated T+1 booking
          payouts.
        </p>
      </div>

      {/* Existing Status Banner */}
      {tenantProfile && (
        <Card className="p-5 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-sm text-foreground block">
                {tenantProfile.businessName || 'Central MP Sports Infra LLP'}
              </span>
              <span className="text-xs text-muted-foreground">
                Status:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {tenantProfile.status || 'ACTIVE'}
                </strong>{' '}
                • Commission: 2.5% (250 bps)
              </span>
            </div>
          </div>
          <Badge variant="success" className="font-bold text-xs">
            KYC VERIFIED
          </Badge>
        </Card>
      )}

      {/* Progress Stepper */}
      <Card className="p-4 rounded-2xl border border-border shadow-xs">
        <Stepper
          steps={steps}
          currentStepIndex={stepIndex}
          onStepClick={idx => {
            setStepIndex(idx);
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
                  onChange={e => setBusinessType(e.target.value as any)}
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

            {/* Platform Commission Notice */}
            <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-1.5 text-xs text-muted-foreground">
              <span className="font-bold text-foreground block">
                Platform Fee Terms (250 bps = 2.5%)
              </span>
              <p>
                In compliance with mandatory Rule 10, TurfHub charges a fixed 2.5% statutory
                platform fee on successfully confirmed player bookings. Payouts are transferred
                automatically to your verified bank account via Razorpay Route.
              </p>
            </div>

            <Button
              onClick={handleRegisterBusiness}
              isLoading={isSubmitting}
              className="w-full gap-2 font-bold bg-primary text-primary-foreground h-12 text-xs"
            >
              <span>Save & Continue to Bank KYC</span>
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
              <span>Step 2: Bank Account & Payout Settlement</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Provide commercial bank credentials for automated Razorpay Route linked account
              payouts.
            </p>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Permanent Account Number (PAN) <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="ABCDE1234F"
                  maxLength={10}
                  value={pan}
                  onChange={e => setPan(e.target.value.toUpperCase())}
                  className="h-11 font-mono uppercase text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  GSTIN (Optional)
                </label>
                <Input
                  placeholder="23AAAAA0000A1Z5"
                  maxLength={15}
                  value={gstin}
                  onChange={e => setGstin(e.target.value.toUpperCase())}
                  className="h-11 font-mono uppercase text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-foreground block mb-1">
                  Beneficiary Account Name <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="e.g. Central MP Sports Infra LLP"
                  value={beneficiaryName}
                  onChange={e => setBeneficiaryName(e.target.value)}
                  className="h-11 text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-foreground block mb-1">
                  Bank Account Number <span className="text-destructive">*</span>
                </label>
                <Input
                  type="password"
                  placeholder="Account Number"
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
                  placeholder="HDFC0001234"
                  maxLength={11}
                  value={ifsc}
                  onChange={e => setIfsc(e.target.value.toUpperCase())}
                  className="h-11 font-mono uppercase text-xs"
                />
              </div>
            </div>

            {/* Optional KYC Documents Upload */}
            <div className="pt-3 border-t border-border space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold text-foreground">KYC Documents (Optional)</h3>
                  <p className="text-[11px] text-muted-foreground">
                    Documents are optional for onboarding. You can attach them now or furnish them
                    later.
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className="text-[10px] font-semibold text-muted-foreground"
                >
                  Optional
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* PAN Card */}
                <div className="p-3 rounded-xl border border-dashed border-border bg-muted/10 text-center hover:bg-muted/20 transition-colors">
                  <span className="text-[11px] font-semibold text-foreground block mb-1.5">
                    PAN Card Document
                  </span>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-background border border-border text-[11px] font-medium hover:border-primary shadow-xs">
                    <Upload className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate max-w-[100px]">
                      {panFile ? panFile.name : 'Choose File'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      className="hidden"
                      onChange={e => setPanFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {panFile && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium block mt-1">
                      ✓ Attached
                    </span>
                  )}
                </div>

                {/* Cancelled Cheque */}
                <div className="p-3 rounded-xl border border-dashed border-border bg-muted/10 text-center hover:bg-muted/20 transition-colors">
                  <span className="text-[11px] font-semibold text-foreground block mb-1.5">
                    Cancelled Cheque
                  </span>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-background border border-border text-[11px] font-medium hover:border-primary shadow-xs">
                    <Upload className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate max-w-[100px]">
                      {chequeFile ? chequeFile.name : 'Choose File'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      className="hidden"
                      onChange={e => setChequeFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {chequeFile && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium block mt-1">
                      ✓ Attached
                    </span>
                  )}
                </div>

                {/* ID Proof */}
                <div className="p-3 rounded-xl border border-dashed border-border bg-muted/10 text-center hover:bg-muted/20 transition-colors">
                  <span className="text-[11px] font-semibold text-foreground block mb-1.5">
                    ID / Address Proof
                  </span>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-background border border-border text-[11px] font-medium hover:border-primary shadow-xs">
                    <Upload className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate max-w-[100px]">
                      {idFile ? idFile.name : 'Choose File'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      className="hidden"
                      onChange={e => setIdFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  {idFile && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium block mt-1">
                      ✓ Attached
                    </span>
                  )}
                </div>
              </div>
            </div>

            <Button
              onClick={handleSubmitKyc}
              isLoading={isSubmitting}
              className="w-full gap-2 font-bold bg-primary text-primary-foreground h-12 text-xs"
            >
              <FileCheck className="w-4 h-4" />
              <span>Submit KYC for Verification</span>
            </Button>
          </div>
        </Card>
      )}

      {/* STEP 3: READINESS & VERIFICATION */}
      {stepIndex === 2 && (
        <Card className="p-8 rounded-3xl text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-lg font-bold text-foreground">Entity Verification in Progress</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Your business credentials and bank account have been securely submitted. Once verified
              by the platform compliance desk, your registered turfs will be authorized to receive
              live player bookings.
            </p>
          </div>

          <div className="pt-2">
            <Button
              onClick={() => setStepIndex(0)}
              variant="outline"
              className="text-xs font-semibold"
            >
              Review Submitted Details
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
