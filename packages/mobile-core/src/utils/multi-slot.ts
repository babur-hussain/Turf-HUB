export const MAX_CONSECUTIVE_SLOTS = 6;

export interface SlotLike {
  id?: string;
  slotId?: string;
  slotIds?: string[];
  startTime: string | Date;
  endTime: string | Date;
  durationMinutes?: number;
  isMergedSession?: boolean;
  mergedSlotCount?: number;
  state?: string;
  pricePaise?: number;
  basePricePaise?: number;
  isDynamic?: boolean;
  hasManualOverride?: boolean;
  priceTag?: string;
}

export function getAtomicSlotIds(slot: SlotLike): string[] {
  if (Array.isArray(slot.slotIds) && slot.slotIds.length > 0) {
    return slot.slotIds.map(String);
  }
  const id = getSlotIdentifier(slot);
  return id ? [id] : [];
}

export interface SessionPackageRuleLike {
  durationMinutes: number;
  label?: string;
  discountBps?: number;
  fixedTotalPaise?: number;
  active?: boolean;
}

export function formatSlotDurationLabel(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '1 hr';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} hr${h > 1 ? 's' : ''}` : `${h} hr ${m} min`;
}

export function getSlotIdentifier(slot: SlotLike): string {
  return String(slot.slotId || slot.id || '');
}

function getSortedSlots<T extends SlotLike>(slots: T[]): T[] {
  return [...slots].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
  );
}

function isRangeAvailableAndContiguous(range: SlotLike[]): boolean {
  if (range.length === 0) return false;
  for (let i = 0; i < range.length; i++) {
    const curr = range[i]!;
    if (curr.state !== 'AVAILABLE') {
      return false;
    }
    if (i < range.length - 1) {
      const next = range[i + 1]!;
      const currEnd = new Date(curr.endTime).getTime();
      const nextStart = new Date(next.startTime).getTime();
      if (!Number.isFinite(currEnd) || !Number.isFinite(nextStart) || currEnd !== nextStart) {
        return false;
      }
    }
  }
  return true;
}

export interface ToggleSlotResult {
  nextSelectedIds: string[];
  notice: 'MAX_SLOTS_EXCEEDED' | null;
}

/**
 * Selects or trims a contiguous range of up to `maxSlots` available slots.
 * Non-contiguous jumps reset the selection cleanly to the newly tapped slot.
 */
export function toggleConsecutiveSlot(
  slots: SlotLike[],
  currentSelectedIds: string[],
  tappedSlotId: string,
  maxSlots: number = MAX_CONSECUTIVE_SLOTS,
): ToggleSlotResult {
  const sorted = getSortedSlots(slots);
  const tappedIdx = sorted.findIndex(s => getSlotIdentifier(s) === tappedSlotId);
  if (tappedIdx === -1 || sorted[tappedIdx]?.state !== 'AVAILABLE') {
    return { nextSelectedIds: currentSelectedIds, notice: null };
  }

  const validCurrentSet = new Set(
    sorted.filter(s => s.state === 'AVAILABLE').map(getSlotIdentifier),
  );
  const currentIndexes = sorted
    .map((s, idx) =>
      currentSelectedIds.includes(getSlotIdentifier(s)) && validCurrentSet.has(getSlotIdentifier(s))
        ? idx
        : -1,
    )
    .filter(idx => idx !== -1);

  if (currentIndexes.length === 0) {
    return { nextSelectedIds: [tappedSlotId], notice: null };
  }

  const firstIdx = currentIndexes[0]!;
  const lastIdx = currentIndexes[currentIndexes.length - 1]!;

  // Tapping inside the current selection
  if (tappedIdx >= firstIdx && tappedIdx <= lastIdx) {
    if (currentIndexes.length === 1) {
      return { nextSelectedIds: [], notice: null };
    }
    if (tappedIdx === firstIdx) {
      return {
        nextSelectedIds: sorted.slice(firstIdx + 1, lastIdx + 1).map(getSlotIdentifier),
        notice: null,
      };
    }
    if (tappedIdx === lastIdx) {
      return {
        nextSelectedIds: sorted.slice(firstIdx, lastIdx).map(getSlotIdentifier),
        notice: null,
      };
    }
    // Interior tap collapses cleanly to that single slot
    return { nextSelectedIds: [tappedSlotId], notice: null };
  }

  // Extending before firstIdx or after lastIdx
  const rangeStart = Math.min(firstIdx, tappedIdx);
  const rangeEnd = Math.max(lastIdx, tappedIdx);
  const candidateRange = sorted.slice(rangeStart, rangeEnd + 1);

  if (!isRangeAvailableAndContiguous(candidateRange)) {
    return { nextSelectedIds: [tappedSlotId], notice: null };
  }

  if (candidateRange.length > maxSlots) {
    const isAdjacentEdge = tappedIdx === firstIdx - 1 || tappedIdx === lastIdx + 1;
    if (currentIndexes.length >= maxSlots && isAdjacentEdge) {
      return {
        nextSelectedIds: sorted.slice(firstIdx, lastIdx + 1).map(getSlotIdentifier),
        notice: 'MAX_SLOTS_EXCEEDED',
      };
    }
    return { nextSelectedIds: [tappedSlotId], notice: null };
  }

  return {
    nextSelectedIds: candidateRange.map(getSlotIdentifier),
    notice: null,
  };
}

export interface SelectDurationResult {
  nextSelectedIds: string[];
  notice: 'INSUFFICIENT_CONTIGUOUS_SLOTS' | 'MAX_SLOTS_EXCEEDED' | null;
}

/**
 * Selects a contiguous range of slots starting at `startSlotId` covering `targetDurationMinutes`.
 */
export function selectConsecutiveDurationWindow(
  slots: SlotLike[],
  startSlotId: string,
  targetDurationMinutes: number,
  maxSlots: number = MAX_CONSECUTIVE_SLOTS,
): SelectDurationResult {
  const sorted = getSortedSlots(slots);
  const startIdx = sorted.findIndex(s => getSlotIdentifier(s) === startSlotId);
  if (startIdx === -1 || sorted[startIdx]?.state !== 'AVAILABLE') {
    return { nextSelectedIds: [], notice: 'INSUFFICIENT_CONTIGUOUS_SLOTS' };
  }

  const collected: SlotLike[] = [];
  let accumulatedMinutes = 0;

  for (let i = startIdx; i < sorted.length; i++) {
    const curr = sorted[i]!;
    if (curr.state !== 'AVAILABLE') break;

    if (collected.length > 0) {
      const prev = collected[collected.length - 1]!;
      if (new Date(prev.endTime).getTime() !== new Date(curr.startTime).getTime()) {
        break;
      }
    }

    collected.push(curr);
    const slotDur = Math.max(
      1,
      Math.round((new Date(curr.endTime).getTime() - new Date(curr.startTime).getTime()) / 60000),
    );
    if (accumulatedMinutes + slotDur > targetDurationMinutes && curr.isMergedSession) {
      return { nextSelectedIds: [], notice: 'INSUFFICIENT_CONTIGUOUS_SLOTS' };
    }
    accumulatedMinutes += slotDur;

    if (collected.length > maxSlots) {
      return { nextSelectedIds: [], notice: 'MAX_SLOTS_EXCEEDED' };
    }

    if (accumulatedMinutes >= targetDurationMinutes) {
      return { nextSelectedIds: collected.map(getSlotIdentifier), notice: null };
    }
  }

  return { nextSelectedIds: [], notice: 'INSUFFICIENT_CONTIGUOUS_SLOTS' };
}

export interface SlotSelectionSummary<T extends SlotLike = SlotLike> {
  selectedSlots: T[];
  selectedCardIds: string[];
  selectedSlotIds: string[];
  count: number;
  durationMinutes: number;
  rawSlotSubtotalPaise: number;
  packageDiscountPaise: number;
  packageLabel?: string;
  totalPaise: number;
  startTime: string;
  endTime: string;
}

export function summarizeSelectedSlots<T extends SlotLike>(
  slots: T[],
  selectedIds: string[],
  packageDiscounts?: SessionPackageRuleLike[],
): SlotSelectionSummary<T> | null {
  if (selectedIds.length === 0) return null;
  const selectedSet = new Set(selectedIds);
  const selectedSlots = getSortedSlots(slots).filter(s => selectedSet.has(getSlotIdentifier(s)));
  if (selectedSlots.length === 0) return null;

  const selectedCardIds = selectedSlots.map(getSlotIdentifier);
  const expandedSlotIds = selectedSlots.flatMap(getAtomicSlotIds);

  const rawSlotSubtotalPaise = selectedSlots.reduce(
    (sum, s) => sum + Math.max(0, Math.round(Number(s.pricePaise || 0))),
    0,
  );
  const first = selectedSlots[0]!;
  const last = selectedSlots[selectedSlots.length - 1]!;
  const durationMinutes = Math.max(
    0,
    Math.round((new Date(last.endTime).getTime() - new Date(first.startTime).getTime()) / 60000),
  );

  let packageDiscountPaise = 0;
  let totalPaise = rawSlotSubtotalPaise;
  let packageLabel: string | undefined;

  const hasLockedOverride = selectedSlots.some(
    s => Boolean(s.hasManualOverride) || Boolean(s.isMergedSession),
  );
  const pkg = (packageDiscounts || []).find(
    p => p.active !== false && p.durationMinutes === durationMinutes,
  );
  if (pkg && !hasLockedOverride && rawSlotSubtotalPaise > 0) {
    if (pkg.fixedTotalPaise && pkg.fixedTotalPaise > 0) {
      const clampedFixed = Math.max(100 * expandedSlotIds.length, Math.round(pkg.fixedTotalPaise));
      packageDiscountPaise = Math.max(0, rawSlotSubtotalPaise - clampedFixed);
      totalPaise = clampedFixed;
      packageLabel = pkg.label;
    } else if (pkg.discountBps && pkg.discountBps > 0) {
      packageDiscountPaise = Math.round((rawSlotSubtotalPaise * pkg.discountBps) / 10000);
      totalPaise = Math.max(
        100 * expandedSlotIds.length,
        rawSlotSubtotalPaise - packageDiscountPaise,
      );
      packageLabel = pkg.label;
    }
  }

  return {
    selectedSlots,
    selectedCardIds,
    selectedSlotIds: expandedSlotIds,
    count: expandedSlotIds.length,
    durationMinutes,
    rawSlotSubtotalPaise,
    packageDiscountPaise,
    packageLabel,
    totalPaise,
    startTime: String(first.startTime),
    endTime: String(last.endTime),
  };
}

export function parseSlotIdsParam(
  slotIdsParam?: string | string[],
  fallbackSlotId?: string | string[],
): string[] {
  const candidates: string[] = [];

  if (Array.isArray(slotIdsParam)) {
    for (const item of slotIdsParam) {
      if (typeof item === 'string' && item.trim()) candidates.push(item.trim());
    }
  } else if (typeof slotIdsParam === 'string' && slotIdsParam.trim()) {
    const trimmed = slotIdsParam.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && item.trim()) candidates.push(item.trim());
          }
        }
      } catch {
        // Fallback below
      }
    }
    if (candidates.length === 0) {
      for (const part of trimmed.split(',')) {
        if (part.trim()) candidates.push(part.trim());
      }
    }
  }

  if (candidates.length === 0 && typeof fallbackSlotId === 'string' && fallbackSlotId.trim()) {
    candidates.push(fallbackSlotId.trim());
  }

  return Array.from(new Set(candidates));
}
