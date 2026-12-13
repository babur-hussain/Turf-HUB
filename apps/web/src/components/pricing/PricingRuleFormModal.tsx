'use client';

import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Switch } from '@/components/ui/Switch';
import { Sparkles, Lock, CalendarClock, IndianRupee, Percent } from 'lucide-react';
import type {
  CreateRuleInput,
  DayTypeValue,
  ManualOverridePayload,
  OverrideDurationModeType,
  PricingAdjustmentModeType,
  PricingRuleDto,
  PricingRuleKindType,
  PricingStackModeType,
} from '@turfhub/api-client';
import { cn } from '@/lib/utils';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SMART_RULE_PRESETS = [
  {
    id: 'evening-peak',
    label: 'Prime Evening Surge (+20%)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    adjustmentMode: 'PERCENT_DELTA' as PricingAdjustmentModeType,
    adjustmentBps: 2000,
    dayType: 'ALL' as DayTypeValue,
    startTime: '18:00',
    endTime: '22:00',
    priority: 20,
    reason: 'Prime floodlight evening demand',
  },
  {
    id: 'weekend-boost',
    label: 'Weekend Special (+₹300/slot)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    adjustmentMode: 'FLAT_DELTA' as PricingAdjustmentModeType,
    adjustmentPaise: 30000,
    dayType: 'WEEKEND' as DayTypeValue,
    startTime: '06:00',
    endTime: '23:00',
    priority: 15,
    reason: 'Saturday/Sunday high traffic premium',
  },
  {
    id: 'occupancy-surge',
    label: 'High Demand Surge (≥70% booked, +15%)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    adjustmentMode: 'PERCENT_DELTA' as PricingAdjustmentModeType,
    adjustmentBps: 1500,
    dayType: 'ALL' as DayTypeValue,
    startTime: '06:00',
    endTime: '23:00',
    occupancyThresholdPct: 70,
    priority: 30,
    reason: 'Automated scarcity surge above 70% daily occupancy',
  },
  {
    id: 'early-bird',
    label: 'Early-Bird Discount (7+ days ahead, -10%)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    adjustmentMode: 'PERCENT_DELTA' as PricingAdjustmentModeType,
    adjustmentBps: -1000,
    dayType: 'ALL' as DayTypeValue,
    startTime: '06:00',
    endTime: '17:00',
    minLeadMinutes: 10080,
    priority: 10,
    reason: 'Advance booking reward for daytime slots',
  },
  {
    id: 'last-minute-fill',
    label: 'Last-Minute Flash Deal (<3h, -20%)',
    ruleKind: 'DYNAMIC' as PricingRuleKindType,
    adjustmentMode: 'PERCENT_DELTA' as PricingAdjustmentModeType,
    adjustmentBps: -2000,
    dayType: 'ALL' as DayTypeValue,
    startTime: '06:00',
    endTime: '17:00',
    maxLeadMinutes: 180,
    priority: 25,
    reason: 'Fill unsold slots within 3 hours of kickoff',
  },
];

interface RuleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRule: PricingRuleDto | null;
  defaultRuleKind?: PricingRuleKindType;
  availableGrounds?: Array<{ id: string; name: string; sport: string }>;
  selectedGroundId: string;
  allowMultiGround?: boolean;
  isSubmitting?: boolean;
  onSave: (payload: CreateRuleInput & { groundIds?: string[] }, ruleId?: string) => Promise<void>;
}

export function PricingRuleFormModal({
  open,
  onOpenChange,
  editingRule,
  defaultRuleKind = 'DYNAMIC',
  availableGrounds = [],
  selectedGroundId,
  allowMultiGround = false,
  isSubmitting = false,
  onSave,
}: RuleModalProps) {
  const [name, setName] = useState('');
  const [ruleKind, setRuleKind] = useState<PricingRuleKindType>('DYNAMIC');
  const [adjustmentMode, setAdjustmentMode] = useState<PricingAdjustmentModeType>('PERCENT_DELTA');
  const [rupeesPrice, setRupeesPrice] = useState('1200');
  const [percentDelta, setPercentDelta] = useState('15');
  const [flatRupeesDelta, setFlatRupeesDelta] = useState('200');
  const [dayType, setDayType] = useState<DayTypeValue>('ALL');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [specificDatesText, setSpecificDatesText] = useState('');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('22:00');
  const [priority, setPriority] = useState('15');
  const [stackMode, setStackMode] = useState<PricingStackModeType>('STACK');
  const [occupancyThresholdPct, setOccupancyThresholdPct] = useState('');
  const [minLeadHours, setMinLeadHours] = useState('');
  const [maxLeadHours, setMaxLeadHours] = useState('');
  const [validFromDate, setValidFromDate] = useState('');
  const [validToDate, setValidToDate] = useState('');
  const [reason, setReason] = useState('');
  const [active, setActive] = useState(true);
  const [targetGroundIds, setTargetGroundIds] = useState<string[]>([selectedGroundId]);

  useEffect(() => {
    if (!open) return;
    if (editingRule) {
      setName(editingRule.name);
      setRuleKind(editingRule.ruleKind || 'BASE');
      setAdjustmentMode(editingRule.adjustmentMode || 'FIXED_PAISE');
      setRupeesPrice(String(Math.round((editingRule.pricePaise || 120000) / 100)));
      setPercentDelta(String((editingRule.adjustmentBps || 0) / 100));
      setFlatRupeesDelta(String(Math.round((editingRule.adjustmentPaise || 0) / 100)));
      setDayType(editingRule.dayType || 'ALL');
      setDaysOfWeek(editingRule.daysOfWeek || []);
      setSpecificDatesText(
        (editingRule.dates || []).map(d => new Date(d).toISOString().slice(0, 10)).join(', '),
      );
      setStartTime(editingRule.startTime);
      setEndTime(editingRule.endTime);
      setPriority(String(editingRule.priority ?? 10));
      setStackMode(editingRule.stackMode || 'STACK');
      setOccupancyThresholdPct(
        editingRule.occupancyThresholdPct !== undefined
          ? String(editingRule.occupancyThresholdPct)
          : '',
      );
      setMinLeadHours(
        editingRule.minLeadMinutes !== undefined
          ? String(Math.round(editingRule.minLeadMinutes / 60))
          : '',
      );
      setMaxLeadHours(
        editingRule.maxLeadMinutes !== undefined
          ? String(Math.round(editingRule.maxLeadMinutes / 60))
          : '',
      );
      setValidFromDate(editingRule.validFrom ? editingRule.validFrom.slice(0, 10) : '');
      setValidToDate(editingRule.validTo ? editingRule.validTo.slice(0, 10) : '');
      setReason(editingRule.reason || '');
      setActive(editingRule.active !== false);
      setTargetGroundIds([editingRule.groundId]);
    } else {
      setName('');
      setRuleKind(defaultRuleKind);
      setAdjustmentMode(defaultRuleKind === 'BASE' ? 'FIXED_PAISE' : 'PERCENT_DELTA');
      setRupeesPrice('1200');
      setPercentDelta('15');
      setFlatRupeesDelta('200');
      setDayType('ALL');
      setDaysOfWeek([]);
      setSpecificDatesText('');
      setStartTime('18:00');
      setEndTime('22:00');
      setPriority('15');
      setStackMode('STACK');
      setOccupancyThresholdPct('');
      setMinLeadHours('');
      setMaxLeadHours('');
      setValidFromDate('');
      setValidToDate('');
      setReason('');
      setActive(true);
      setTargetGroundIds([selectedGroundId]);
    }
  }, [open, editingRule, selectedGroundId, defaultRuleKind]);

  const applyPreset = (preset: (typeof SMART_RULE_PRESETS)[number]) => {
    setName(preset.label);
    setRuleKind(preset.ruleKind);
    setAdjustmentMode(preset.adjustmentMode);
    if (preset.adjustmentBps !== undefined) {
      setPercentDelta(String(preset.adjustmentBps / 100));
    }
    if (preset.adjustmentPaise !== undefined) {
      setFlatRupeesDelta(String(preset.adjustmentPaise / 100));
    }
    setDayType(preset.dayType);
    setStartTime(preset.startTime);
    setEndTime(preset.endTime);
    setPriority(String(preset.priority));
    setOccupancyThresholdPct(
      preset.occupancyThresholdPct !== undefined ? String(preset.occupancyThresholdPct) : '',
    );
    setMinLeadHours(
      preset.minLeadMinutes !== undefined ? String(Math.round(preset.minLeadMinutes / 60)) : '',
    );
    setMaxLeadHours(
      preset.maxLeadMinutes !== undefined ? String(Math.round(preset.maxLeadMinutes / 60)) : '',
    );
    setReason(preset.reason || '');
  };

  const toggleDayOfWeek = (d: number) => {
    setDaysOfWeek(prev => (prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d].sort()));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const dates =
      dayType === 'SPECIFIC_DATES'
        ? specificDatesText
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
        : undefined;

    const payload: CreateRuleInput & { groundIds?: string[] } = {
      name: name.trim(),
      ruleKind,
      adjustmentMode,
      dayType,
      daysOfWeek: daysOfWeek.length > 0 ? daysOfWeek : undefined,
      dates,
      startTime,
      endTime,
      pricePaise:
        adjustmentMode === 'FIXED_PAISE' ? Math.round(Number(rupeesPrice || 0) * 100) : undefined,
      adjustmentBps:
        adjustmentMode === 'PERCENT_DELTA'
          ? Math.round(Number(percentDelta || 0) * 100)
          : undefined,
      adjustmentPaise:
        adjustmentMode === 'FLAT_DELTA'
          ? Math.round(Number(flatRupeesDelta || 0) * 100)
          : undefined,
      priority: Number(priority || 0),
      stackMode,
      occupancyThresholdPct: occupancyThresholdPct ? Number(occupancyThresholdPct) : undefined,
      minLeadMinutes: minLeadHours ? Math.round(Number(minLeadHours) * 60) : undefined,
      maxLeadMinutes: maxLeadHours ? Math.round(Number(maxLeadHours) * 60) : undefined,
      validFrom: validFromDate ? `${validFromDate}T00:00:00.000Z` : undefined,
      validTo: validToDate ? `${validToDate}T23:59:59.999Z` : undefined,
      reason: reason.trim() || undefined,
      active,
      ...(allowMultiGround && !editingRule ? { groundIds: targetGroundIds } : {}),
    };

    await onSave(payload, editingRule?._id || editingRule?.id);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            {editingRule ? 'Edit Pricing Rule' : 'Create Pricing Rule'}
          </DialogTitle>
          <DialogDescription>
            Configure a base slab or smart automated rule with time, weekday, holiday, demand surge,
            and lead-time triggers. Integer paise math is enforced automatically.
          </DialogDescription>
        </DialogHeader>

        {!editingRule && (
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Quick India Presets</Label>
            <div className="flex flex-wrap gap-1.5">
              {SMART_RULE_PRESETS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="text-xs px-2.5 py-1.5 rounded-lg border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/40 transition-colors text-left font-medium"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Rule Name *</Label>
              <Input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Prime Evening Floodlight Surge"
                required
              />
            </div>
            <div>
              <Label>Rule Layer</Label>
              <select
                value={ruleKind}
                onChange={e => {
                  const next = e.target.value as PricingRuleKindType;
                  setRuleKind(next);
                  if (next === 'BASE') {
                    setAdjustmentMode('FIXED_PAISE');
                  }
                }}
                className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="BASE">Base Rate Slab (Fixed Price)</option>
                <option value="DYNAMIC">Smart Dynamic Modifier (Surge / Discount)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border border-border bg-muted/20">
            <div>
              <Label>Pricing Action</Label>
              <select
                value={adjustmentMode}
                onChange={e => setAdjustmentMode(e.target.value as PricingAdjustmentModeType)}
                className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="FIXED_PAISE">Set Fixed Price (₹)</option>
                <option value="PERCENT_DELTA">Adjust by % (+/-)</option>
                <option value="FLAT_DELTA">Adjust by Flat ₹ (+/-)</option>
              </select>
            </div>

            {adjustmentMode === 'FIXED_PAISE' && (
              <div>
                <Label>Slot Price (₹) *</Label>
                <div className="relative">
                  <IndianRupee className="h-3.5 w-3.5 absolute left-3 top-3 text-muted-foreground" />
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    value={rupeesPrice}
                    onChange={e => setRupeesPrice(e.target.value)}
                    className="pl-8"
                    required
                  />
                </div>
              </div>
            )}

            {adjustmentMode === 'PERCENT_DELTA' && (
              <div>
                <Label>Adjustment % (e.g. 15 or -10)</Label>
                <div className="relative">
                  <Percent className="h-3.5 w-3.5 absolute left-3 top-3 text-muted-foreground" />
                  <Input
                    type="number"
                    min={-90}
                    max={300}
                    step={0.5}
                    value={percentDelta}
                    onChange={e => setPercentDelta(e.target.value)}
                    className="pl-8"
                    required
                  />
                </div>
              </div>
            )}

            {adjustmentMode === 'FLAT_DELTA' && (
              <div>
                <Label>Flat Delta ₹ (e.g. 200 or -150)</Label>
                <div className="relative">
                  <IndianRupee className="h-3.5 w-3.5 absolute left-3 top-3 text-muted-foreground" />
                  <Input
                    type="number"
                    step={1}
                    value={flatRupeesDelta}
                    onChange={e => setFlatRupeesDelta(e.target.value)}
                    className="pl-8"
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <Label>Priority & Stacking</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  value={priority}
                  onChange={e => setPriority(e.target.value)}
                  className="w-20"
                  title="Higher number evaluates first"
                />
                {ruleKind === 'DYNAMIC' && (
                  <select
                    value={stackMode}
                    onChange={e => setStackMode(e.target.value as PricingStackModeType)}
                    className="flex-1 h-10 rounded-lg border border-border bg-background px-2 text-xs"
                  >
                    <option value="STACK">Stack</option>
                    <option value="EXCLUSIVE">Exclusive</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Schedule & Days */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Day Scope</Label>
              <select
                value={dayType}
                onChange={e => setDayType(e.target.value as DayTypeValue)}
                className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="ALL">All Days</option>
                <option value="WEEKDAY">Weekdays</option>
                <option value="WEEKEND">Weekends</option>
                <option value="SPECIFIC_DATES">Specific Calendar Dates</option>
              </select>
            </div>
            <div>
              <Label>Start Time</Label>
              <Input
                type="time"
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>End Time (overnight supported)</Label>
              <Input
                type="time"
                value={endTime}
                onChange={e => setEndTime(e.target.value)}
                required
              />
            </div>
          </div>

          {dayType === 'SPECIFIC_DATES' ? (
            <div>
              <Label>Calendar Dates (comma-separated YYYY-MM-DD)</Label>
              <Input
                value={specificDatesText}
                onChange={e => setSpecificDatesText(e.target.value)}
                placeholder="2026-12-25, 2026-12-31, 2027-01-01"
              />
            </div>
          ) : (
            <div>
              <Label className="text-xs">
                Specific Days Filter (optional — leave empty for Day Scope)
              </Label>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {DAY_NAMES.map((dName, idx) => {
                  const selected = daysOfWeek.includes(idx);
                  return (
                    <button
                      key={dName}
                      type="button"
                      onClick={() => toggleDayOfWeek(idx)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-xs font-medium border transition-colors',
                        selected
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background border-border text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {dName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Smart Conditions */}
          {ruleKind === 'DYNAMIC' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border border-primary/20 bg-primary/5">
              <div>
                <Label className="text-xs">Demand Surge Threshold (%)</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={occupancyThresholdPct}
                  onChange={e => setOccupancyThresholdPct(e.target.value)}
                  placeholder="e.g. 70 (optional)"
                />
              </div>
              <div>
                <Label className="text-xs">Early-Bird Min Lead (Hours)</Label>
                <Input
                  type="number"
                  min={0}
                  value={minLeadHours}
                  onChange={e => setMinLeadHours(e.target.value)}
                  placeholder="e.g. 168 (7 days)"
                />
              </div>
              <div>
                <Label className="text-xs">Last-Minute Max Lead (Hours)</Label>
                <Input
                  type="number"
                  min={0}
                  value={maxLeadHours}
                  onChange={e => setMaxLeadHours(e.target.value)}
                  placeholder="e.g. 3 hours"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Active From Date (optional)</Label>
              <Input
                type="date"
                value={validFromDate}
                onChange={e => setValidFromDate(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">Active Until Date (optional)</Label>
              <Input
                type="date"
                value={validToDate}
                onChange={e => setValidToDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label className="text-xs">Internal Reason / Player Display Note (optional)</Label>
            <Input
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g. IPL Season Evening Peak / Early-Bird Reward"
            />
          </div>

          {allowMultiGround && !editingRule && availableGrounds.length > 1 && (
            <div>
              <Label className="text-xs">Apply to Grounds</Label>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {availableGrounds.map(g => {
                  const checked = targetGroundIds.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        setTargetGroundIds(prev =>
                          prev.includes(g.id)
                            ? prev.length > 1
                              ? prev.filter(x => x !== g.id)
                              : prev
                            : [...prev, g.id],
                        )
                      }
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-xs border font-medium transition-colors',
                        checked
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background border-border text-muted-foreground',
                      )}
                    >
                      {g.name} ({g.sport})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2">
              <Switch checked={active} onCheckedChange={setActive} />
              <span className="text-sm font-medium">Rule Active</span>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : editingRule ? 'Save Changes' : 'Create Rule'}
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ManualOverrideModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slotOptions: Array<{ startTime: string; endTime: string; pricePaise?: number }>;
  availableGrounds?: Array<{ id: string; name: string; sport: string }>;
  selectedGroundId: string;
  allowMultiGround?: boolean;
  isSubmitting?: boolean;
  onSave: (payload: ManualOverridePayload & { groundIds?: string[] }) => Promise<void>;
}

const DURATION_SPAN_PRESETS = [
  { label: '1 Day (Today)', mode: 'TEMPORARY' as OverrideDurationModeType, days: 1 },
  { label: '2 Days', mode: 'TEMPORARY' as OverrideDurationModeType, days: 2 },
  { label: '1 Week (7 Days)', mode: 'TEMPORARY' as OverrideDurationModeType, days: 7 },
  { label: '9 Days', mode: 'TEMPORARY' as OverrideDurationModeType, days: 9 },
  { label: '14 Days', mode: 'TEMPORARY' as OverrideDurationModeType, days: 14 },
  { label: 'Custom Days / Range', mode: 'TEMPORARY' as OverrideDurationModeType, days: 5 },
  { label: 'Permanent', mode: 'PERMANENT' as OverrideDurationModeType, days: undefined },
];

export function ManualSlotOverrideModal({
  open,
  onOpenChange,
  slotOptions,
  availableGrounds = [],
  selectedGroundId,
  allowMultiGround = false,
  isSubmitting = false,
  onSave,
}: ManualOverrideModalProps) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const [name, setName] = useState('Special Slot Override');
  const [selectedWindows, setSelectedWindows] = useState<
    Array<{ startTime: string; endTime: string }>
  >([]);
  const [customStart, setCustomStart] = useState('18:00');
  const [customEnd, setCustomEnd] = useState('19:00');
  const [overrideMode, setOverrideMode] = useState<OverrideDurationModeType>('TEMPORARY');
  const [startDate, setStartDate] = useState(todayStr);
  const [durationDays, setDurationDays] = useState('1');
  const [endDate, setEndDate] = useState('');
  const [adjustmentMode, setAdjustmentMode] = useState<PricingAdjustmentModeType>('FIXED_PAISE');
  const [rupeesPrice, setRupeesPrice] = useState('1800');
  const [percentDelta, setPercentDelta] = useState('25');
  const [flatDeltaRupees, setFlatDeltaRupees] = useState('300');
  const [lockPrice, setLockPrice] = useState(true);
  const [reason, setReason] = useState('');
  const [targetGroundIds, setTargetGroundIds] = useState<string[]>([selectedGroundId]);

  const firstSlotWindow = slotOptions[0]
    ? { startTime: slotOptions[0].startTime, endTime: slotOptions[0].endTime }
    : null;

  useEffect(() => {
    if (!open) return;
    setName('');
    setSelectedWindows(firstSlotWindow ? [firstSlotWindow] : []);
    setOverrideMode('TEMPORARY');
    setStartDate(todayStr);
    setDurationDays('1');
    setEndDate('');
    setAdjustmentMode('FIXED_PAISE');
    setRupeesPrice('1800');
    setLockPrice(true);
    setReason('');
    setTargetGroundIds([selectedGroundId]);
    // Reset only when modal opens or active ground changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedGroundId]);

  const toggleSlotWindow = (w: { startTime: string; endTime: string }) => {
    setSelectedWindows(prev => {
      const exists = prev.some(x => x.startTime === w.startTime && x.endTime === w.endTime);
      if (exists) {
        return prev.filter(x => !(x.startTime === w.startTime && x.endTime === w.endTime));
      }
      return [...prev, w];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const windows =
      selectedWindows.length > 0
        ? selectedWindows
        : [{ startTime: customStart, endTime: customEnd }];

    const payload: ManualOverridePayload & { groundIds?: string[] } = {
      name:
        name.trim() ||
        (overrideMode === 'PERMANENT'
          ? 'Permanent Custom Slot Price'
          : `${durationDays || 1}-Day Slot Price Override`),
      timeWindows: windows,
      overrideMode,
      ...(overrideMode === 'TEMPORARY'
        ? {
            startDate,
            durationDays: endDate ? undefined : Math.max(1, Number(durationDays || 1)),
            endDate: endDate || undefined,
          }
        : {}),
      adjustmentMode,
      pricePaise:
        adjustmentMode === 'FIXED_PAISE' ? Math.round(Number(rupeesPrice || 0) * 100) : undefined,
      adjustmentBps:
        adjustmentMode === 'PERCENT_DELTA'
          ? Math.round(Number(percentDelta || 0) * 100)
          : undefined,
      adjustmentPaise:
        adjustmentMode === 'FLAT_DELTA'
          ? Math.round(Number(flatDeltaRupees || 0) * 100)
          : undefined,
      lockPrice,
      priority: overrideMode === 'TEMPORARY' ? 200 : 120,
      reason: reason.trim() || undefined,
      ...(allowMultiGround ? { groundIds: targetGroundIds } : {}),
    };

    await onSave(payload);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-amber-500" />
            Manual Slot Price Override
          </DialogTitle>
          <DialogDescription>
            Override exact slot prices permanently or for 1 day, 2 days, 1 week, 9 days, or any
            custom date window.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label>Override Duration *</Label>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {DURATION_SPAN_PRESETS.map(p => {
                const isSelected =
                  p.mode === overrideMode &&
                  (p.mode === 'PERMANENT' || (!endDate && Number(durationDays) === p.days));
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setOverrideMode(p.mode);
                      if (p.days !== undefined) {
                        setDurationDays(String(p.days));
                        setEndDate('');
                      }
                    }}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                      isSelected
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-background border-border text-foreground hover:bg-muted',
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {overrideMode === 'TEMPORARY' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border border-amber-500/30 bg-amber-500/5">
              <div>
                <Label className="text-xs">Start Date</Label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label className="text-xs">Number of Days (N)</Label>
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={durationDays}
                  onChange={e => {
                    setDurationDays(e.target.value);
                    setEndDate('');
                  }}
                />
              </div>
              <div>
                <Label className="text-xs">Or Exact End Date</Label>
                <Input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={e => setEndDate(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* Pick specific time slots */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label className="text-xs">
                Select Time Slots to Override ({selectedWindows.length} selected)
              </Label>
              {slotOptions.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedWindows(
                      selectedWindows.length === slotOptions.length
                        ? []
                        : slotOptions.map(s => ({ startTime: s.startTime, endTime: s.endTime })),
                    )
                  }
                  className="text-xs text-primary font-medium hover:underline"
                >
                  {selectedWindows.length === slotOptions.length ? 'Clear All' : 'Select All Slots'}
                </button>
              )}
            </div>

            {slotOptions.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-40 overflow-y-auto p-2 rounded-lg border border-border bg-muted/20">
                {slotOptions.map(s => {
                  const key = `${s.startTime}-${s.endTime}`;
                  const active = selectedWindows.some(
                    w => w.startTime === s.startTime && w.endTime === s.endTime,
                  );
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        toggleSlotWindow({ startTime: s.startTime, endTime: s.endTime })
                      }
                      className={cn(
                        'px-2 py-1.5 rounded-md text-xs font-medium border text-center transition-colors',
                        active
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background border-border hover:border-primary/40',
                      )}
                    >
                      <div>
                        {s.startTime}–{s.endTime}
                      </div>
                      {s.pricePaise ? (
                        <div className="text-[10px] opacity-80">
                          Now ₹{Math.round(s.pricePaise / 100)}
                        </div>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Window Start</Label>
                  <Input
                    type="time"
                    value={customStart}
                    onChange={e => setCustomStart(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Window End</Label>
                  <Input
                    type="time"
                    value={customEnd}
                    onChange={e => setCustomEnd(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Override Pricing Mode</Label>
              <select
                value={adjustmentMode}
                onChange={e => setAdjustmentMode(e.target.value as PricingAdjustmentModeType)}
                className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm"
              >
                <option value="FIXED_PAISE">Exact Slot Price (₹)</option>
                <option value="PERCENT_DELTA">Percentage Adjustment (+/- %)</option>
                <option value="FLAT_DELTA">Flat Adjustment (+/- ₹)</option>
              </select>
            </div>
            <div>
              <Label>
                {adjustmentMode === 'FIXED_PAISE'
                  ? 'New Slot Price (₹) *'
                  : adjustmentMode === 'PERCENT_DELTA'
                    ? 'Percentage (+/- %) *'
                    : 'Flat Delta (₹) *'}
              </Label>
              {adjustmentMode === 'FIXED_PAISE' ? (
                <Input
                  type="number"
                  min={1}
                  value={rupeesPrice}
                  onChange={e => setRupeesPrice(e.target.value)}
                  required
                />
              ) : adjustmentMode === 'PERCENT_DELTA' ? (
                <Input
                  type="number"
                  min={-90}
                  max={300}
                  value={percentDelta}
                  onChange={e => setPercentDelta(e.target.value)}
                  required
                />
              ) : (
                <Input
                  type="number"
                  value={flatDeltaRupees}
                  onChange={e => setFlatDeltaRupees(e.target.value)}
                  required
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Label / Campaign Title</Label>
              <Input
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. 9-Day Navratri Floodlight Special"
              />
            </div>
            <div>
              <Label>Reason / Notes (optional)</Label>
              <Input
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="e.g. Corporate booking demand"
              />
            </div>
          </div>

          {allowMultiGround && availableGrounds.length > 1 && (
            <div>
              <Label className="text-xs">Apply Override to Grounds</Label>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {availableGrounds.map(g => {
                  const checked = targetGroundIds.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() =>
                        setTargetGroundIds(prev =>
                          prev.includes(g.id)
                            ? prev.length > 1
                              ? prev.filter(x => x !== g.id)
                              : prev
                            : [...prev, g.id],
                        )
                      }
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-xs border font-medium transition-colors',
                        checked
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background border-border text-muted-foreground',
                      )}
                    >
                      {g.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/20">
            <div className="space-y-0.5 pr-4">
              <div className="text-sm font-medium flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-amber-500" />
                Lock Final Price (Ignore Dynamic Rules & Bundles)
              </div>
              <p className="text-xs text-muted-foreground">
                Recommended: guarantees the exact manual rate is charged without extra surge or
                discounts.
              </p>
            </div>
            <Switch checked={lockPrice} onCheckedChange={setLockPrice} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Applying Override...' : 'Apply Slot Override'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
