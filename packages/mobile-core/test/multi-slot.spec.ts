import { describe, it, expect } from 'vitest';
import {
  toggleConsecutiveSlot,
  selectConsecutiveDurationWindow,
  formatSlotDurationLabel,
  summarizeSelectedSlots,
  parseSlotIdsParam,
  type SlotLike,
} from '../src/utils/multi-slot';

function makeDaySlots(states: string[] = []): SlotLike[] {
  const baseDate = '2026-12-07';
  const count = states.length || 8;
  return Array.from({ length: count }, (_, idx) => {
    const startH = 6 + idx;
    const endH = 7 + idx;
    return {
      slotId: `slot_${startH}`,
      startTime: `${baseDate}T${String(startH).padStart(2, '0')}:00:00.000Z`,
      endTime: `${baseDate}T${String(endH).padStart(2, '0')}:00:00.000Z`,
      state: states[idx] || 'AVAILABLE',
      pricePaise: idx >= 4 ? 150000 : 120000,
    };
  });
}

describe('Multi-Slot Consecutive Booking Helpers', () => {
  it('selects and extends a consecutive range of available slots', () => {
    const slots = makeDaySlots();

    const r1 = toggleConsecutiveSlot(slots, [], 'slot_6');
    expect(r1).toEqual({ nextSelectedIds: ['slot_6'], notice: null });

    // Extending forward from slot_6 to slot_8 auto-fills slot_7
    const r2 = toggleConsecutiveSlot(slots, r1.nextSelectedIds, 'slot_8');
    expect(r2).toEqual({
      nextSelectedIds: ['slot_6', 'slot_7', 'slot_8'],
      notice: null,
    });

    const summary = summarizeSelectedSlots(slots, r2.nextSelectedIds);
    expect(summary?.count).toBe(3);
    expect(summary?.totalPaise).toBe(360000);
    expect(summary?.startTime).toBe('2026-12-07T06:00:00.000Z');
    expect(summary?.endTime).toBe('2026-12-07T09:00:00.000Z');
  });

  it('trims edge slots on tap and collapses interior tap cleanly', () => {
    const slots = makeDaySlots();
    const initial = ['slot_6', 'slot_7', 'slot_8'];

    const trimmedStart = toggleConsecutiveSlot(slots, initial, 'slot_6');
    expect(trimmedStart.nextSelectedIds).toEqual(['slot_7', 'slot_8']);

    const trimmedEnd = toggleConsecutiveSlot(slots, initial, 'slot_8');
    expect(trimmedEnd.nextSelectedIds).toEqual(['slot_6', 'slot_7']);

    const collapsedMiddle = toggleConsecutiveSlot(slots, initial, 'slot_7');
    expect(collapsedMiddle.nextSelectedIds).toEqual(['slot_7']);

    const clearedSingle = toggleConsecutiveSlot(slots, ['slot_7'], 'slot_7');
    expect(clearedSingle.nextSelectedIds).toEqual([]);
  });

  it('resets to tapped slot across a booked/held gap instead of bridging booked slots', () => {
    const slots = makeDaySlots(['AVAILABLE', 'BOOKED', 'AVAILABLE', 'AVAILABLE']);

    const r1 = toggleConsecutiveSlot(slots, ['slot_6'], 'slot_8');
    expect(r1).toEqual({ nextSelectedIds: ['slot_8'], notice: null });

    const r2 = toggleConsecutiveSlot(slots, r1.nextSelectedIds, 'slot_9');
    expect(r2).toEqual({ nextSelectedIds: ['slot_8', 'slot_9'], notice: null });
  });

  it('enforces the 6-slot consecutive maximum when adding an adjacent 7th slot', () => {
    const slots = makeDaySlots();
    const sixSlots = ['slot_6', 'slot_7', 'slot_8', 'slot_9', 'slot_10', 'slot_11'];

    const res = toggleConsecutiveSlot(slots, sixSlots, 'slot_12');
    expect(res.notice).toBe('MAX_SLOTS_EXCEEDED');
    expect(res.nextSelectedIds).toEqual(sixSlots);

    const summary = summarizeSelectedSlots(slots, sixSlots);
    expect(summary?.totalPaise).toBe(4 * 120000 + 2 * 150000);
  });

  it('parses JSON array, comma-separated, and fallback slotId route parameters', () => {
    expect(parseSlotIdsParam('["a","b","a"]')).toEqual(['a', 'b']);
    expect(parseSlotIdsParam('a, b, c')).toEqual(['a', 'b', 'c']);
    expect(parseSlotIdsParam(undefined, 'single_1')).toEqual(['single_1']);
    expect(parseSlotIdsParam(undefined, undefined)).toEqual([]);
  });

  it('selects contiguous custom duration windows (90m, 120m, 180m) and applies integer-paise package discounts', () => {
    const slots30: SlotLike[] = Array.from({ length: 8 }, (_, idx) => {
      const startTotalMin = 6 * 60 + idx * 30;
      const endTotalMin = startTotalMin + 30;
      const sH = String(Math.floor(startTotalMin / 60)).padStart(2, '0');
      const sM = String(startTotalMin % 60).padStart(2, '0');
      const eH = String(Math.floor(endTotalMin / 60)).padStart(2, '0');
      const eM = String(endTotalMin % 60).padStart(2, '0');
      return {
        slotId: `s_${idx}`,
        startTime: `2026-12-07T${sH}:${sM}:00.000Z`,
        endTime: `2026-12-07T${eH}:${eM}:00.000Z`,
        state: idx === 5 ? 'BOOKED' : 'AVAILABLE',
        pricePaise: 60000, // ₹600 per 30m slot
      };
    });

    // 90 min (1 hr 30 min) starting at s_0 -> picks 3 slots (s_0, s_1, s_2)
    const r90 = selectConsecutiveDurationWindow(slots30, 's_0', 90, 8);
    expect(r90.notice).toBeNull();
    expect(r90.nextSelectedIds).toEqual(['s_0', 's_1', 's_2']);

    // Cannot bridge over booked slot s_5 for 180 min starting at s_2
    const rBlocked = selectConsecutiveDurationWindow(slots30, 's_2', 180, 8);
    expect(rBlocked.notice).toBe('INSUFFICIENT_CONTIGUOUS_SLOTS');

    // Summary with 10% package discount for 120 min (4 slots)
    const summary120 = summarizeSelectedSlots(
      slots30,
      ['s_0', 's_1', 's_2', 's_3'],
      [{ durationMinutes: 120, discountBps: 1000, label: '2 Hr Pack', active: true }],
    );
    expect(summary120?.durationMinutes).toBe(120);
    expect(summary120?.rawSlotSubtotalPaise).toBe(240000);
    expect(summary120?.packageDiscountPaise).toBe(24000);
    expect(summary120?.totalPaise).toBe(216000);
    expect(formatSlotDurationLabel(90)).toBe('1 hr 30 min');
    expect(formatSlotDurationLabel(180)).toBe('3 hrs');
  });

  it('expands merged session cards into underlying atomic slotIds cleanly', () => {
    const slots = [
      {
        slotId: 'slot_a',
        slotIds: ['slot_a', 'slot_b', 'slot_c'],
        startTime: '2026-12-09T00:30:00.000Z',
        endTime: '2026-12-09T03:30:00.000Z',
        durationMinutes: 180,
        isMergedSession: true,
        mergedSlotCount: 3,
        state: 'AVAILABLE',
        pricePaise: 300000,
        hasManualOverride: true,
      },
      {
        slotId: 'slot_d',
        startTime: '2026-12-09T03:30:00.000Z',
        endTime: '2026-12-09T04:30:00.000Z',
        state: 'AVAILABLE',
        pricePaise: 120000,
      },
    ];

    const summary = summarizeSelectedSlots(slots, ['slot_a']);
    expect(summary?.selectedCardIds).toEqual(['slot_a']);
    expect(summary?.selectedSlotIds).toEqual(['slot_a', 'slot_b', 'slot_c']);
    expect(summary?.count).toBe(3);
    expect(summary?.durationMinutes).toBe(180);
    expect(summary?.totalPaise).toBe(300000);

    // Selecting a 1-hr quick chip cannot force-pick a 3-hr merged session card
    const mismatch = selectConsecutiveDurationWindow(slots, 'slot_a', 60, 6);
    expect(mismatch.notice).toBe('INSUFFICIENT_CONTIGUOUS_SLOTS');
  });
});
