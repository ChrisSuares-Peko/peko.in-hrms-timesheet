// PROTOTYPE-SETUP (Timesheet update, 18 Dec): My team → Team timesheets → To approve (managers) and Payroll →
// Timesheet → To sort out (Admin / HR), from the prototype's TsToApprove. Header "n waiting for you · n late, not
// submitted". Left: Ready to approve (ticked; untick to skip; Review; "Approve n timesheets"), Not submitted yet
// (Remind, Remind all), and for Admin / HR "Stuck with a manager" (Nudge). Right: Needs a look (up to 3 reasons, +n
// more; Review · Ask for update · Approve / Approve change). Approval off → only Not submitted yet.
import { useCallback, useEffect, useMemo, useState } from 'react';

import { ClockCircleOutlined } from '@ant-design/icons';
import { Button, Checkbox, Flex, Skeleton, Typography } from 'antd';

import StatusTag from '@src/components/peko/StatusTag';
import { formatDuration } from '@src/prototype/rules/attendance';

import { AskUpdateModal, EmptyLine, FlagLine, ReviewCard, plural, useReviewScope, useToast } from './reviewShared';
import TsReviewSheet from './TsReviewSheet';
import { getTsReviewQueue, tsApproveMany, tsAskUpdate, tsNudge, tsRemind, type TsAudience } from '../api';
import TimesheetReviewDrawer, { type ReviewTarget } from '../team/TimesheetReviewDrawer';
import type { TsLateItem, TsReviewItem, TsReviewQueue } from '../types';

const keyOf = (x: { employee: { id: number }; weekStart: string }) => `${x.employee.id}|${x.weekStart}`;
const LATE_SHOWN = 8;

const TsToApprove = ({ audience, mode, onChanged }: { audience: TsAudience; mode?: string; onChanged?: () => void }) => {
    const scope = useReviewScope(audience);
    const toast = useToast();
    const hr = audience === 'hr';
    const [q, setQ] = useState<TsReviewQueue | null>(null);
    const [off, setOff] = useState<Set<string>>(new Set());
    const [rev, setRev] = useState<TsReviewItem | null>(null);
    const [full, setFull] = useState<ReviewTarget | null>(null);
    const [ask, setAsk] = useState<TsReviewItem | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    const load = useCallback(async () => {
        const res = await getTsReviewQueue(scope, audience);
        setQ(res || null);
        return res || null;
    }, [scope, audience]);
    useEffect(() => {
        load();
    }, [load]);
    const changed = async () => {
        const next = await load();
        onChanged?.();
        return next;
    };

    /** The order Review → "Approve and next" walks: ready ones first, then the ones that need a look. */
    const rows = useMemo(() => (q ? [...q.ready, ...q.look] : []), [q]);
    const chosen = (q?.ready ?? []).filter(r => !off.has(keyOf(r)));
    const nextAfter = (item: TsReviewItem) => rows[rows.findIndex(r => keyOf(r) === keyOf(item)) + 1] ?? null;

    const approve = async (items: TsReviewItem[]) => {
        const res = await tsApproveMany(
            scope,
            audience,
            items.map(r => ({ employeeId: r.employee.id, weekStart: r.weekStart }))
        );
        if (!res) return false;
        if (res.approved) toast(items.length === 1 ? `Approved for ${items[0].employee.name}` : `${plural(res.approved, 'timesheet')} approved`);
        return res.approved > 0;
    };
    const approveChosen = async () => {
        setBusy('all');
        await approve(chosen);
        setOff(new Set());
        await changed();
        setBusy(null);
    };
    const approveFromSheet = async (item: TsReviewItem) => {
        const next = nextAfter(item);
        const ok = await approve([item]);
        const fresh = await changed();
        const still = next && fresh ? [...fresh.ready, ...fresh.look].find(r => keyOf(r) === keyOf(next)) : null;
        setRev(ok ? (still ?? null) : item);
        return ok;
    };
    const remind = async (list: TsLateItem[]) => {
        setBusy(list.length === 1 ? keyOf(list[0]) : 'remind-all');
        const res = await tsRemind(
            scope,
            audience,
            list.map(l => ({ employeeId: l.employee.id, weekStart: l.weekStart }))
        );
        setBusy(null);
        if (res && res.sent) toast(`Reminder sent to ${res.sent === 1 ? list[0].employee.name : `${res.sent} people`}`);
    };
    const nudge = async (approverId: number, name: string) => {
        setBusy(`nudge-${approverId}`);
        const res = await tsNudge(scope, approverId);
        setBusy(null);
        if (res) toast(`Nudge sent to ${name}`);
    };

    if (!q) return <Skeleton active paragraph={{ rows: 8 }} />;
    const stuckCount = (q.stuck ?? []).reduce((n, g) => n + g.items.length, 0);
    const waiting = q.ready.length + q.look.length;

    return (
        <Flex vertical gap={14} data-ts-to-approve={audience}>
            <div className="text-sm">
                <b className="font-medium">{q.approvalOn ? `${waiting} waiting for you` : 'Approval is off'}</b>
                <span className="text-[var(--peko-muted)]">
                    {' '}
                    · {q.late.length} late, not submitted
                    {hr && stuckCount ? ` · ${stuckCount} stuck with managers` : ''}
                </span>
            </div>
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                <Flex vertical gap={16} className="min-w-0">
                    {q.approvalOn && (
                        <ReviewCard
                            icon="✓"
                            tone="good"
                            title={`Ready to approve · ${q.ready.length}`}
                            sub={
                                mode === 'both'
                                    ? 'Hours match what’s needed each day and sit inside check-in / check-out. No changes after approval.'
                                    : 'Hours match what’s needed each day. No overtime or changes after approval.'
                            }
                            data-card="ready"
                        >
                            {q.ready.length ? (
                                <>
                                    <div className="px-4">
                                        {q.ready.map(r => (
                                            <div key={keyOf(r)} className="flex items-center gap-2.5 border-0 border-b border-solid border-[var(--peko-line)] py-2.5 text-sm last:border-b-0" data-ready-row={keyOf(r)}>
                                                <Checkbox
                                                    checked={!off.has(keyOf(r))}
                                                    aria-label={`Include ${r.employee.name}, ${r.label}`}
                                                    onChange={e =>
                                                        setOff(prev => {
                                                            const next = new Set(prev);
                                                            if (e.target.checked) next.delete(keyOf(r));
                                                            else next.add(keyOf(r));
                                                            return next;
                                                        })
                                                    }
                                                />
                                                <span className="min-w-0 flex-1">
                                                    <b className="font-medium">{r.employee.name}</b>{' '}
                                                    <span className="text-xs text-[var(--peko-muted)]">
                                                        · {r.label}
                                                        {hr ? ` · ${r.employee.department}` : ''}
                                                    </span>
                                                </span>
                                                <Button size="small" type="text" onClick={() => setRev(r)}>
                                                    Review
                                                </Button>
                                                <span className="whitespace-nowrap text-xs text-[var(--peko-muted)]">
                                                    {formatDuration(r.loggedMinutes)} of {formatDuration(r.neededMinutes)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                    <Flex align="center" gap={10} className="border-0 border-t border-solid border-[var(--peko-border)] bg-[var(--peko-subtle)] px-4 py-3">
                                        <Typography.Text type="secondary" className="flex-1 text-xs">
                                            Each one is still a normal approval, recorded with your name.
                                        </Typography.Text>
                                        <Button type="primary" disabled={!chosen.length} loading={busy === 'all'} onClick={approveChosen} data-approve-n>
                                            Approve {plural(chosen.length, 'timesheet')}
                                        </Button>
                                    </Flex>
                                </>
                            ) : (
                                <EmptyLine>Nothing ready right now.</EmptyLine>
                            )}
                        </ReviewCard>
                    )}
                    <ReviewCard
                        icon={<ClockCircleOutlined />}
                        title={`Not submitted yet · ${q.late.length}`}
                        sub="Past weeks with time still to send. Employees already get the automatic reminders."
                        right={
                            q.late.length > 1 ? (
                                <Button size="small" loading={busy === 'remind-all'} onClick={() => remind(q.late)} data-remind-all>
                                    Remind all
                                </Button>
                            ) : null
                        }
                        data-card="late"
                    >
                        {q.late.length ? (
                            <div className="px-4">
                                {q.late.slice(0, LATE_SHOWN).map(l => (
                                    <div key={keyOf(l)} className="flex flex-wrap items-center gap-2.5 border-0 border-b border-solid border-[var(--peko-line)] py-2.5 text-sm last:border-b-0" data-late-row={keyOf(l)}>
                                        <span className="min-w-0 flex-1">
                                            <b className="font-medium">{l.employee.name}</b>{' '}
                                            <span className="text-xs text-[var(--peko-muted)]">
                                                · {l.label} · {plural(l.daysLate, 'day')} late{l.sentBack ? ' · sent back' : ''}
                                            </span>
                                        </span>
                                        <span className="text-xs text-[var(--peko-error-ink)]">{l.leftMinutes ? `${formatDuration(l.leftMinutes)} to log` : 'Ready to submit'}</span>
                                        <Button size="small" loading={busy === keyOf(l)} onClick={() => remind([l])}>
                                            Remind
                                        </Button>
                                    </div>
                                ))}
                                {q.late.length > LATE_SHOWN && (
                                    <div className="py-2.5 text-xs text-[var(--peko-muted)]">
                                        {q.late.length - LATE_SHOWN} more in {hr ? 'All timesheets' : 'Team timesheets'}
                                    </div>
                                )}
                            </div>
                        ) : (
                            <EmptyLine>Everyone is up to date.</EmptyLine>
                        )}
                    </ReviewCard>
                    {hr && stuckCount > 0 && (
                        <ReviewCard icon={<ClockCircleOutlined />} tone="warn" title={`Stuck with a manager · ${stuckCount}`} sub="Waiting 2+ days. One nudge covers everything they’re holding." data-card="stuck">
                            <div className="px-4">
                                {(q.stuck ?? []).map(g => (
                                    <div key={g.approver.id} className="flex flex-wrap items-center gap-2.5 border-0 border-b border-solid border-[var(--peko-line)] py-2.5 text-sm last:border-b-0" data-stuck-row={g.approver.id}>
                                        <span className="min-w-0 flex-1">
                                            <b className="font-medium">{g.approver.name}</b>{' '}
                                            <span className="text-xs text-[var(--peko-muted)]">
                                                · {g.items.length} waiting · {g.items.map(x => x.employee.name.split(' ')[0]).join(', ')}
                                            </span>
                                        </span>
                                        <span className={`text-xs ${g.items[0].waited >= 5 ? 'text-[var(--peko-error-ink)]' : 'text-[var(--peko-warning-ink)]'}`}>oldest {plural(g.items[0].waited, 'day')}</span>
                                        <Button size="small" loading={busy === `nudge-${g.approver.id}`} onClick={() => nudge(g.approver.id, g.approver.name)}>
                                            Nudge
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </ReviewCard>
                    )}
                </Flex>
                <Flex vertical gap={16} className="min-w-0">
                    {q.approvalOn ? (
                        <ReviewCard icon="!" tone="warn" title={`Needs a look · ${q.look.length}`} sub="Only the part that needs checking is shown." data-card="look">
                            {q.look.length ? (
                                q.look.map(r => (
                                    <Flex key={keyOf(r)} vertical gap={8} className="border-0 border-b border-solid border-[var(--peko-border)] px-4 py-3.5 last:border-b-0" data-look-row={keyOf(r)}>
                                        <Flex gap={8} align="center" wrap="wrap">
                                            <b className="text-sm font-medium">{r.employee.name}</b>
                                            <span className="text-xs text-[var(--peko-muted)]">
                                                · {r.label} · {formatDuration(r.loggedMinutes)} of {formatDuration(r.neededMinutes)}
                                                {hr ? ` · ${r.employee.department}` : ''}
                                            </span>
                                            {r.change && <StatusTag tone="warning">Change</StatusTag>}
                                        </Flex>
                                        {r.flags.slice(0, 3).map((f, i) => (
                                            <FlagLine key={`${f.kind}-${f.date ?? i}`} flag={f} />
                                        ))}
                                        {r.flags.length > 3 && <span className="text-xs text-[var(--peko-muted)]">+{r.flags.length - 3} more</span>}
                                        <Flex gap={8} align="center">
                                            <Button size="small" onClick={() => setRev(r)}>
                                                Review
                                            </Button>
                                            <span className="flex-1" />
                                            <Button size="small" onClick={() => setAsk(r)}>
                                                Ask for update
                                            </Button>
                                            <Button
                                                size="small"
                                                type="primary"
                                                disabled={Boolean(r.cannotApprove)}
                                                loading={busy === keyOf(r)}
                                                onClick={async () => {
                                                    setBusy(keyOf(r));
                                                    await approve([r]);
                                                    await changed();
                                                    setBusy(null);
                                                }}
                                            >
                                                {r.change ? 'Approve change' : 'Approve'}
                                            </Button>
                                        </Flex>
                                    </Flex>
                                ))
                            ) : (
                                <EmptyLine>Nothing needs a closer look.</EmptyLine>
                            )}
                        </ReviewCard>
                    ) : (
                        <ReviewCard
                            icon="i"
                            title="Approval is off"
                            sub={`Timesheets are approved as soon as they’re submitted. You can still view them and ask for updates in ${hr ? 'All timesheets' : 'Team timesheets'}.`}
                            data-card="approval-off"
                        >
                            {null}
                        </ReviewCard>
                    )}
                </Flex>
            </div>
            <TsReviewSheet
                item={rev}
                mode={mode}
                hasNext={Boolean(rev && nextAfter(rev))}
                onClose={() => setRev(null)}
                onApprove={approveFromSheet}
                onAsk={item => setAsk(item)}
                onFull={item => {
                    setRev(null);
                    setFull({ employeeId: item.employee.id, date: item.weekStart });
                }}
            />
            <TimesheetReviewDrawer
                target={full}
                reviewer={hr ? 'PAYROLL' : 'MANAGER'}
                onClose={() => setFull(null)}
                onDecided={() => {
                    changed();
                }}
            />
            <AskUpdateModal
                target={ask ? { name: ask.employee.name, label: ask.label, waiting: true } : null}
                onCancel={() => setAsk(null)}
                onSend={async note => {
                    if (!ask) return false;
                    const res = await tsAskUpdate(scope, audience, ask.employee.id, ask.weekStart, note);
                    if (!res) return false;
                    toast(res.sentBack ? `Sent back to ${ask.employee.name}` : `Update requested from ${ask.employee.name}`);
                    if (rev && keyOf(rev) === keyOf(ask)) {
                        const next = nextAfter(rev);
                        const fresh = await changed();
                        setRev(next && fresh ? ([...fresh.ready, ...fresh.look].find(r => keyOf(r) === keyOf(next)) ?? null) : null);
                    } else {
                        await changed();
                    }
                    setAsk(null);
                    return true;
                }}
            />
        </Flex>
    );
};

export default TsToApprove;
