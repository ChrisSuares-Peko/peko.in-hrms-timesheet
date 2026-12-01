// PROTOTYPE-SETUP (Leave types, "Shorten notice period"): unused days bring the last working day earlier, counted the
// way the type counts leave.
import { describe, expect, it } from 'vitest';

import { exitText, shortenedLastDay, type WorkCalendar } from '../leave';

const cal: WorkCalendar = { weeklyOff: ['SATURDAY', 'SUNDAY'], isHoliday: d => d === '2026-12-15' };
const noHolidays: WorkCalendar = { weeklyOff: ['SATURDAY', 'SUNDAY'], isHoliday: () => false };

describe('shortenedLastDay', () => {
    it('the tooltip example: Fri 18 Dec, 5 unused days → working days Fri 11 Dec, calendar days Sun 13 Dec', () => {
        expect(shortenedLastDay('2026-12-18', [{ days: 5, count: 'working' }], noHolidays)).toBe('2026-12-11');
        expect(shortenedLastDay('2026-12-18', [{ days: 5, count: 'calendar' }], noHolidays)).toBe('2026-12-13');
    });
    it('working days skip public holidays', () => {
        // 18, 17, 16, 14 come off (15 is a holiday); the day before is Fri 11.
        expect(shortenedLastDay('2026-12-18', [{ days: 4, count: 'working' }], cal)).toBe('2026-12-11');
    });
    it('several types apply in turn; half days left over don’t move the date; nothing unused leaves it alone', () => {
        expect(shortenedLastDay('2026-12-18', [{ days: 1, count: 'working' }, { days: 2, count: 'calendar' }], noHolidays)).toBe('2026-12-15');
        expect(shortenedLastDay('2026-12-18', [{ days: 1.5, count: 'working' }], noHolidays)).toBe('2026-12-17');
        expect(shortenedLastDay('2026-12-18', [{ days: 0.5, count: 'working' }], noHolidays)).toBe('2026-12-18');
        expect(shortenedLastDay('2026-12-18', [], noHolidays)).toBe('2026-12-18');
    });
});

describe('exitText', () => {
    it('names the option "Shorten notice period"', () => {
        expect(exitText({ kind: 'yearly', exitOpts: ['prepone'] })).toBe('Shorten notice period');
    });
});
