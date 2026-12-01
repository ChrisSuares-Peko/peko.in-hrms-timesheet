// PROTOTYPE-SETUP (Leave types, "Unused leave on leaving"): the ESS leaving banner names what happens per type.
import { describe, expect, it } from 'vitest';

import { settlementText } from '../leaveUi';

describe('settlementText (ESS leaving banner)', () => {
    it('encash types say "encashed"; shorten-notice types say they shorten the notice period and name the new last working day; overdrawn ones are recovered', () => {
        const text = settlementText({
            exit: {
                date: '2026-12-18',
                settlement: [
                    { type: 'ANNUAL', name: 'Annual', encash: 3, bringForward: 0, recover: 0 },
                    { type: 'CASUAL', name: 'Casual', encash: 0, bringForward: 2, recover: 0 },
                    { type: 'SICK', name: 'Sick', encash: 0, bringForward: 0, recover: 1.5 },
                ],
                lastDay: '2026-12-16',
            },
        });
        expect(text).toContain('Leaving on Friday, 18 December.');
        expect(text).toContain('Annual: 3 unused days encashed in the final settlement.');
        expect(text).toContain('Casual: 2 days unused shorten the notice period.');
        expect(text).toContain('Last working day: Wednesday, 16 December.');
        expect(text).toContain('Sick: 1.5 days more than earned, recovered in the final settlement.');
    });
    it('both options ticked: the employee’s choice; none: the days lapse', () => {
        const text = settlementText({
            exit: {
                date: '2026-12-18',
                settlement: [
                    { type: 'EL', name: 'Earned', encash: 4, bringForward: 4, recover: 0, choice: true },
                    { type: 'CL', name: 'Casual', encash: 0, bringForward: 0, recover: 0, lapse: 2 },
                ],
            },
        });
        expect(text).toContain('Earned: 4 days unused, your choice: encash them in the final settlement or use them to shorten the notice period.');
        expect(text).toContain('Casual: 2 days unused lapse when you leave.');
    });
    it('nothing left over: "Nothing to settle."', () => {
        expect(settlementText({ exit: { date: '2026-12-18', settlement: [{ type: 'CASUAL', name: 'Casual', encash: 0, bringForward: 0, recover: 0 }] } })).toMatch(/Nothing to settle\.$/);
    });
});
