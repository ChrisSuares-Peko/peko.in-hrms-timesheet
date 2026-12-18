// PROTOTYPE-SETUP (Timesheet update, 18 Dec): the review side panel — "Approve and next" while another waits, the
// reasons worth a look (or "Nothing to check"), and a change touching a processed month can't be approved.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { TsReviewItem } from '../../types';
import TsReviewSheet from '../TsReviewSheet';

const item = (patch: Partial<TsReviewItem> = {}): TsReviewItem => ({
    employee: { id: 1004, name: 'Sneha Iyer', employeeId: 'ACME-004', designation: 'Designer', department: 'Design' },
    weekStart: '2026-12-07',
    periodEnd: '2026-12-13',
    label: '7–13 Dec 2026',
    status: 'SUBMITTED',
    loggedMinutes: 2400,
    neededMinutes: 2400,
    flags: [],
    clean: true,
    change: false,
    edited: false,
    cells: ['07', '08', '09', '10', '11', '12', '13'].map((d, i) => ({ date: `2026-12-${d}`, kind: i < 5 ? 'ok' : 'off', text: i < 5 ? '8h' : 'Off', logged: i < 5 ? 480 : 0, target: i < 5 ? 480 : 0 })),
    codes: ['12301'],
    stepLabel: 'Level 1',
    final: false,
    ...patch,
});

const noop = () => undefined;

describe('TsReviewSheet', () => {
    it('“Approve and next” while another waits; Approve on the last one', async () => {
        const onApprove = vi.fn().mockResolvedValue(true);
        const { rerender } = render(<TsReviewSheet item={item()} hasNext onClose={noop} onApprove={onApprove} onAsk={noop} onFull={noop} />);
        expect(await screen.findByText('Nothing to check')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Approve and next' }));
        await waitFor(() => expect(onApprove).toHaveBeenCalledWith(expect.objectContaining({ weekStart: '2026-12-07' })));
        rerender(<TsReviewSheet item={item()} hasNext={false} onClose={noop} onApprove={onApprove} onAsk={noop} onFull={noop} />);
        expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    });

    it('lists what’s worth a look; a change offers See changes; a processed month can’t be approved', async () => {
        const onAsk = vi.fn();
        render(
            <TsReviewSheet
                item={item({
                    clean: false,
                    change: true,
                    edited: true,
                    flags: [
                        { kind: 'change', text: 'Changed after it was approved', tone: 'amber' },
                        { date: '2026-12-08', kind: 'short', text: 'Tue 8 Dec: 1h short', tone: 'red' },
                    ],
                    cannotApprove: 'Payroll is processed for part of this change, so it can’t be approved. Ask for an update instead.',
                })}
                hasNext={false}
                onClose={noop}
                onApprove={vi.fn()}
                onAsk={onAsk}
                onFull={noop}
            />
        );
        expect(await screen.findByText('Worth a look')).toBeTruthy();
        expect(screen.getByText('Tue 8 Dec: 1h short')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'See changes' })).toBeTruthy();
        expect((screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: 'Ask for update' }));
        expect(onAsk).toHaveBeenCalled();
    });
});
