import { describe, it, expect } from 'vitest';
import {
  toggleConsecutiveSlot,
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
});
