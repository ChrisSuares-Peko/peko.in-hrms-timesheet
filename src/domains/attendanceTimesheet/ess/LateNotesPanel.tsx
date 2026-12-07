// PROTOTYPE-SETUP (Attendance module): every attendance deduction this leave year (late check-in, early check-out, half
// day, absent) with its reason ("Late by 20m · 4th this month"), the amount and where it came from; the box scrolls
// and says "No notes" when empty.
// PROTOTYPE-SETUP (Leave module): Attendance → "Notes" — the latest 5 late check-in deductions and their dispute:
//   no dispute yet .... "Late on Tue 13 Oct by 25m. Half a day of Annual leave was deducted. If you weren’t late, raise
//                       a dispute." · Raise dispute
//   pending ........... "Dispute for Tue 13 Oct is waiting for Arjun Mehta. …It’s given back automatically if the
//                       dispute is approved."
//   update requested .. "…is waiting for your update." (the request is in My correction requests)
//   rejected .......... "Your dispute for Tue 13 Oct was rejected by Arjun Mehta. “comment” Half a day … stays
//                       deducted." · Dispute again
//   reversed .......... "Dispute for Tue 13 Oct approved: +0.5 reversed." (green)
// A dispute is an attendance correction for that day; approving it reverses the deduction automatically.
import { useEffect, useState } from 'react';

import { Button, Typography } from 'antd';

import { formatDuration } from '@src/prototype/rules/attendance';
import { deductionReason } from '@src/prototype/rules/attendanceEngine';
import { fmtDays, lateAmountText } from '@src/prototype/rules/leave';

import { getLeaveView } from '../api';
import { Panel } from './ui';
import { useAtsScope } from '../hooks/useAtsScope';
import { fmtDay } from '../leave/leaveUi';
import type { LateDeduction } from '../types';

const { Text } = Typography;

const KIND: Record<string, string> = { late: 'Late check-in', early: 'Early check-out', half: 'Half day', absent: 'Absent' };

const LateNotesPanel = ({ reloadKey, onDispute, className = '' }: { reloadKey: number; onDispute: (date: string) => void; className?: string }) => {
    const scope = useAtsScope();
    const [notes, setNotes] = useState<LateDeduction[] | null>(null);
    useEffect(() => {
        let live = true;
        getLeaveView(scope).then(res => {
            if (live && res) setNotes([...res.lateDeductions].reverse());
        });
        return () => {
            live = false;
        };
    }, [scope, reloadKey]);
    return (
        <Panel title="Notes" subtitle="Attendance deductions and their disputes" className={`flex flex-col ${className}`}>
            {notes && !notes.length && (
                <Text type="secondary" className="text-sm" data-no-notes>
                    No notes
                </Text>
            )}
            <ul className="m-0 flex min-h-0 flex-1 list-none flex-col gap-2 overflow-y-auto p-0" data-late-notes>
                {(notes ?? []).map(d => {
                    const amount = lateAmountText(d);
                    const kind = d.kind ?? 'late';
                    const why = deductionReason({ kind, minutes: d.minutes ?? d.lateMinutes, nth: d.nth ?? 1, every: d.every ?? 1 }, formatDuration);
                    let tone = 'bg-[var(--peko-subtle)]';
                    let body: React.ReactNode;
                    let action: React.ReactNode = null;
                    if (d.state === 'reversed') {
                        tone = 'bg-[var(--peko-success-bg)]';
                        body = (
                            <>
                                <b className="font-medium">Dispute for {fmtDay(d.date)} approved.</b> +{fmtDays(d.days)} reversed, given back to your balance.
                            </>
                        );
                    } else if (d.dispute?.state === 'pending') {
                        tone = 'bg-[var(--peko-info-bg)]';
                        body = (
                            <>
                                <b className="font-medium">
                                    Dispute for {fmtDay(d.date)} is waiting for {d.dispute.with}.
                                </b>{' '}
                                {amount} was deducted ({why}). It’s given back automatically if the dispute is approved.
                            </>
                        );
                    } else if (d.dispute?.state === 'update_requested') {
                        tone = 'bg-[var(--peko-warning-bg)]';
                        body = (
                            <>
                                <b className="font-medium">Dispute for {fmtDay(d.date)} is waiting for your update.</b> {d.dispute.by ? `${d.dispute.by}: “${d.dispute.comment}”. ` : ''}
                                Update it under My disputes.
                            </>
                        );
                    } else if (d.dispute?.state === 'rejected') {
                        tone = 'bg-[var(--peko-error-bg)]';
                        body = (
                            <>
                                <b className="font-medium">
                                    Your dispute for {fmtDay(d.date)} was rejected{d.dispute.by ? ` by ${d.dispute.by}` : ''}.
                                </b>
                                {d.dispute.comment ? ` “${d.dispute.comment}”` : ''} {amount} stays deducted.
                            </>
                        );
                        action = (
                            <Button size="small" onClick={() => onDispute(d.date)} data-dispute-again>
                                Dispute again
                            </Button>
                        );
                    } else {
                        body = (
                            <>
                                <b className="font-medium">
                                    {KIND[kind]} on {fmtDay(d.date)}: {why}.
                                </b>{' '}
                                {amount} was deducted{d.negative ? ' (negative balance)' : ''}. If the record is wrong, raise a dispute.
                            </>
                        );
                        action = (
                            <Button size="small" onClick={() => onDispute(d.date)} data-raise-dispute>
                                Raise dispute
                            </Button>
                        );
                    }
                    return (
                        <li key={`${d.date}-${kind}`} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-4 py-3 ${tone}`} data-late-note={d.dispute?.state ?? d.state}>
                            <Text className="min-w-0 flex-1 basis-[260px] text-sm">{body}</Text>
                            {action}
                        </li>
                    );
                })}
            </ul>
        </Panel>
    );
};

export default LateNotesPanel;
