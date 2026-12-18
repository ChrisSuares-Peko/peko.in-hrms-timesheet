// PROTOTYPE-SETUP (Attendance module): My team → Team member summary. Header: photo / initials, name, title ·
// department · ID, email, shift and "‹ Back to My team". Attendance (month switcher): tiles Present · Late · Half day
// · Absent · On leave · At work · Extra time, then every day of the month (newest first; a day opens its record and
// dispute). Timesheets (week / month). Three lists: Holidays (this year, upcoming first, past greyed, "Worked") ·
// Overtime (approved total this month) · Reimbursements (approved total this month); anything waiting on this manager
// has Review (opens Approvals).
// PROTOTYPE-SETUP: ESS Service 1, Slice 6 — read-only view of a direct report's timesheet
// (`<base>/my-team/members/:employeeId?date=YYYY-MM-DD&review=1`). The viewer shows a "Review and approve"
// shortcut on a submitted week (or one edited after it was sent); it opens the same review drawer as
// "Timesheet approvals" (opened automatically with ?review=1). A small attendance summary for the month sits on top.
import { useCallback, useEffect, useMemo, useState } from 'react';


import { ArrowLeftOutlined, AuditOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Button, Flex, Modal, Result, Skeleton, Typography } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import KpiStrip from '@src/components/peko/KpiStrip';
import StatusTag from '@src/components/peko/StatusTag';
import { useDevPage } from '@src/prototype/devNotes/devPage';
import { hasCheckIn, hasTimesheets } from '@src/prototype/rules/attendance';
import { editedNote } from '@src/prototype/rules/attendanceEngine';

import { getMemberSummary, getMemberAttendance, getMemberMonth, getMemberWeek } from '../api';
import { displayTime, formatDuration } from '../components/format';
import { DayStatusTag } from '../components/StatusTags';
import { useAtsPaths } from '../hooks/useAtsPaths';
import { useAtsScope } from '../hooks/useAtsScope';
import ManagerTimesheetViewer from '../timesheet/manager/ManagerTimesheetViewer';
import type { AttendanceDay, AttendanceMonthView, MemberSummaryView, PersonRef, TimesheetWeekView } from '../types';
import { CountTile, PersonCell, useTeamSettings } from './teamShared';
import TimesheetReviewDrawer from './TimesheetReviewDrawer';
import type { ReviewTarget } from './TimesheetReviewDrawer';

/** "9:30 AM – 6:30 PM (auto)" / "9:31 AM – Missing" / the day's label. */
const dayLine = (d: AttendanceDay) => {
    if (!d.checkIn) return d.label || '';
    let out = 'still in';
    if (d.checkOut) out = `${displayTime(d.checkOut)}${d.auto ? ' (auto)' : ''}`;
    else if (d.status === 'missing-check-out') out = 'Missing';
    return `${displayTime(d.checkIn)} – ${out}`;
};

const isIsoDate = (v: string | null): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v) && dayjs(v).isValid());

const AttendanceSummary = ({ employeeId, initialMonth }: { employeeId: number; initialMonth: string }) => {
    const scope = useAtsScope();
    const [month, setMonth] = useState(initialMonth);
    const [data, setData] = useState<AttendanceMonthView | null>(null);
    const [loading, setLoading] = useState(true);
    const [openDay, setOpenDay] = useState<AttendanceDay | null>(null);
    const thisMonth = dayjs().format('YYYY-MM');

    useEffect(() => {
        let alive = true;
        setLoading(true);
        getMemberAttendance(scope, employeeId, month).then(res => {
            if (!alive) return;
            setData(res || null);
            setLoading(false);
        });
        return () => {
            alive = false;
        };
    }, [scope, employeeId, month]);

    const shift = (n: number) => setMonth(m => dayjs(`${m}-01`).add(n, 'month').format('YYYY-MM'));
    const tot = data?.totals;
    const tiles = tot
        ? [
              { label: 'Present', value: tot.present, color: '#12B76A' },
              { label: 'Late', value: tot.late, color: '#F79009' },
              { label: 'Half day', value: tot.halfDay, color: '#F79009' },
              { label: 'Absent', value: tot.absent, color: '#F04438' },
              { label: 'On leave', value: tot.onLeave, color: '#7A5AF8' },
              { label: 'At work', value: formatDuration(tot.minutesAtWork) },
              { label: 'Extra time', value: tot.overtimeMinutes ? formatDuration(tot.overtimeMinutes) : '—', color: '#027A48' },
          ]
        : [];

    return (
        <div className="rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] bg-white p-4">
            <Flex justify="space-between" align="center" wrap="wrap" gap={8} className="mb-3">
                <Typography.Text strong>Attendance</Typography.Text>
                <Flex gap={6} align="center">
                    <Button size="small" icon={<LeftOutlined />} onClick={() => shift(-1)} aria-label="Previous month" />
                    <Typography.Text className="min-w-[110px] text-center">
                        {data?.monthLabel ?? dayjs(`${month}-01`).format('MMMM YYYY')}
                    </Typography.Text>
                    <Button
                        size="small"
                        icon={<RightOutlined />}
                        onClick={() => shift(1)}
                        disabled={month >= thisMonth}
                        aria-label="Next month"
                    />
                </Flex>
            </Flex>
            {loading && !data && <Skeleton active paragraph={{ rows: 1 }} />}
            {!loading && !data && <Typography.Text type="secondary">Attendance isn&apos;t available for this month.</Typography.Text>}
            {data && (
                <KpiStrip className={loading ? 'opacity-60' : ''}>
                    {tiles.map(t => (
                        <CountTile key={t.label} label={t.label} value={t.value} />
                    ))}
                </KpiStrip>
            )}
            {data && (
                <div className="mt-3 max-h-[320px] overflow-y-auto rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-line)]" data-member-days>
                    {[...data.days]
                        .filter(d => d.date <= dayjs().format('YYYY-MM-DD') && d.status !== 'none')
                        .reverse()
                        .map(d => (
                            <button
                                key={d.date}
                                type="button"
                                onClick={() => setOpenDay(d)}
                                className="flex w-full cursor-pointer items-center gap-3 border-0 border-b border-solid border-[var(--peko-line)] bg-white px-3 py-2 text-left text-sm last:border-b-0 hover:bg-[var(--peko-info-bg)]"
                            >
                                <span className="w-[90px] shrink-0 font-medium">{dayjs(d.date).format('ddd D MMM')}</span>
                                <span className="min-w-0 flex-1 text-[var(--peko-muted)]">
                                    {dayLine(d)}
                                </span>
                                <DayStatusTag status={d.status} label={d.label} />
                            </button>
                        ))}
                </div>
            )}
            <Modal open={Boolean(openDay)} title={openDay ? dayjs(openDay.date).format('dddd, D MMMM') : ''} onCancel={() => setOpenDay(null)} footer={null} destroyOnHidden>
                {openDay && (
                    <Flex vertical gap={6} className="text-sm" data-member-day>
                        <DayStatusTag status={openDay.status} label={openDay.label} />
                        <span>Shift: {openDay.shiftText ?? '—'}</span>
                        <span>
                            Check-in: {openDay.checkIn ? displayTime(openDay.checkIn) : '—'}
                            {/* PROTOTYPE-SETUP (Attendance module): "{time} · {location}". */}
                            {openDay.inLocationText ? ` · ${openDay.inLocationText}` : ''}
                            {openDay.inEdited ? ` · ${editedNote('in', openDay.inEdited)}` : ''}
                        </span>
                        <span>
                            Check-out: {openDay.checkOut ? `${displayTime(openDay.checkOut)}${openDay.outDays ? ' (next day)' : ''}${openDay.auto ? ' (auto)' : ''}` : '—'}
                            {openDay.outLocationText ? ` · ${openDay.outLocationText}` : ''}
                            {openDay.outEdited ? ` · ${editedNote('out', openDay.outEdited)}` : ''}
                        </span>
                        <span>Hours: {openDay.checkOut ? formatDuration(openDay.minutesAtWork) : '—'}</span>
                        {openDay.breaks.length > 0 && <span>Breaks: {openDay.breaks.map(b => `${displayTime(b.start)}–${b.end ? displayTime(b.end) : 'now'}`).join(', ')}</span>}
                        {openDay.correction && <span>Dispute: {openDay.correction.statusLabel}</span>}
                    </Flex>
                )}
            </Modal>
            {data?.locked && data.lockReason && (
                <Typography.Text type="secondary" className="block mt-2 text-xs">
                    {data.lockReason}
                </Typography.Text>
            )}
        </div>
    );
};

/** Holidays · Overtime · Reimbursements, with Review for anything waiting on this manager. */
const MemberLists = ({ summary, onReview }: { summary: MemberSummaryView; onReview: (type: 'overtime' | 'reimbursement') => void }) => (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3" data-member-lists>
        <div className="rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] bg-white p-4">
            <Typography.Text strong className="mb-2 block">
                Holidays
            </Typography.Text>
            <div className="max-h-[260px] overflow-y-auto">
                {summary.holidays.map(h => (
                    <Flex key={h.date} justify="space-between" className={`py-1 text-sm ${h.past ? 'opacity-50' : ''}`}>
                        <span>
                            {dayjs(h.date).format('ddd D MMM')} · {h.name}
                        </span>
                        {h.worked && <StatusTag color="geekblue">Worked</StatusTag>}
                    </Flex>
                ))}
                {!summary.holidays.length && <Typography.Text type="secondary">No holidays this year.</Typography.Text>}
            </div>
        </div>
        <div className="rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] bg-white p-4">
            <Flex justify="space-between" className="mb-2">
                <Typography.Text strong>Overtime</Typography.Text>
                <Typography.Text type="secondary" className="text-xs">
                    Approved this month: {formatDuration(summary.overtimeApprovedMinutes)}
                </Typography.Text>
            </Flex>
            <div className="max-h-[260px] overflow-y-auto">
                {summary.overtime.map(o => (
                    <Flex key={o.id} justify="space-between" align="center" gap={8} className="py-1 text-sm">
                        <span className="min-w-0 truncate">
                            {dayjs(o.date).format('D MMM')} · {formatDuration(o.minutes)} · {o.note}
                        </span>
                        {o.waitingForYou ? (
                            <Button size="small" onClick={() => onReview('overtime')}>
                                Review
                            </Button>
                        ) : (
                            <Typography.Text type="secondary" className="shrink-0 text-xs">
                                {o.statusLabel}
                            </Typography.Text>
                        )}
                    </Flex>
                ))}
                {!summary.overtime.length && <Typography.Text type="secondary">No overtime requests.</Typography.Text>}
            </div>
        </div>
        <div className="rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] bg-white p-4">
            <Flex justify="space-between" className="mb-2">
                <Typography.Text strong>Reimbursements</Typography.Text>
                <Typography.Text type="secondary" className="text-xs">
                    Approved this month: ₹{summary.reimbursementsApproved.toLocaleString('en-IN')}
                </Typography.Text>
            </Flex>
            <div className="max-h-[260px] overflow-y-auto">
                {summary.reimbursements.map(c => (
                    <Flex key={c.id} justify="space-between" align="center" gap={8} className="py-1 text-sm">
                        <span className="min-w-0 truncate">
                            {dayjs(c.date).format('D MMM')} · ₹{c.amount.toLocaleString('en-IN')} · {c.category}
                        </span>
                        {c.waitingForYou ? (
                            <Button size="small" onClick={() => onReview('reimbursement')}>
                                Review
                            </Button>
                        ) : (
                            <Typography.Text type="secondary" className="shrink-0 text-xs">
                                {c.statusLabel}
                            </Typography.Text>
                        )}
                    </Flex>
                ))}
                {!summary.reimbursements.length && <Typography.Text type="secondary">No claims.</Typography.Text>}
            </div>
        </div>
    </div>
);

const MemberTimesheetPage = () => {
    // PROTOTYPE-SETUP (Developer notes): a team member's timesheets (no notes of its own: falls back to My team).
    useDevPage('ess:team:member');
    const scope = useAtsScope();
    const paths = useAtsPaths();
    const navigate = useNavigate();
    const { employeeId: idParam } = useParams<{ employeeId: string }>();
    const [search, setSearch] = useSearchParams();
    const employeeId = Number(idParam);
    const dateParam = search.get('date');
    const initialDate = useMemo(() => (isIsoDate(dateParam) ? dateParam : dayjs().format('YYYY-MM-DD')), [dateParam]);
    const settings = useTeamSettings(scope);

    const [person, setPerson] = useState<PersonRef | null>(null);
    const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
    const [reloadKey, setReloadKey] = useState(0);
    const [target, setTarget] = useState<ReviewTarget | null>(null);
    const [summary, setSummary] = useState<MemberSummaryView | null>(null);
    useEffect(() => {
        if (Number.isFinite(employeeId)) getMemberSummary(scope, employeeId).then(res => res && setSummary(res));
    }, [scope, employeeId]);

    // Header + access check (only direct reports can be viewed — anything else is a 403).
    useEffect(() => {
        let alive = true;
        setState('loading');
        if (!Number.isFinite(employeeId)) {
            setState('error');
            return undefined;
        }
        getMemberWeek(scope, employeeId, initialDate).then(res => {
            if (!alive) return;
            if (!res) {
                setState('error');
                return;
            }
            setPerson(res.employee);
            setState('ok');
            if (search.get('review') === '1') setTarget({ employeeId, date: initialDate });
        });
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scope, employeeId, initialDate]);

    const loadWeek = useCallback(
        async (date: string) => {
            const res = await getMemberWeek(scope, employeeId, date);
            if (res) setPerson(res.employee);
            return res;
        },
        [scope, employeeId]
    );
    const loadMonth = useCallback((month: string) => getMemberMonth(scope, employeeId, month), [scope, employeeId]);

    const weekActions = useCallback(
        (view: TimesheetWeekView) => {
            // PROTOTYPE-SETUP (Timesheet update, part 2): waiting with this viewer (Level 1, the endorser or Level 2).
            const needsReview = view.waitingForViewer ?? view.week.status === 'SUBMITTED';
            if (!needsReview) return null;
            return (
                <Button
                    type="primary"
                    icon={<AuditOutlined />}
                    onClick={() => setTarget({ employeeId, date: view.week.weekStart })}
                >
                    Review and approve
                </Button>
            );
        },
        [employeeId]
    );

    const closeReview = () => {
        setTarget(null);
        if (search.get('review')) {
            const next = new URLSearchParams(search);
            next.delete('review');
            setSearch(next, { replace: true });
        }
    };

    const backTab = settings.mode === 'attendance' ? 'today' : 'timesheets';
    if (state === 'error') {
        return (
            <div className="w-full min-w-0">
                <Result
                    status="403"
                    title="You can't view this timesheet"
                    subTitle="You can only view the timesheets of people who report to you."
                    extra={
                        <Button type="primary" onClick={() => navigate(paths.myTeam())}>
                            Back to My team
                        </Button>
                    }
                />
            </div>
        );
    }

    return (
        <div className="w-full min-w-0">
            {/* PROTOTYPE-SETUP: no section breadcrumb — the layout's ESS breadcrumb (… > My team > name) is the one. */}
            <Flex justify="space-between" align="center" wrap="wrap" gap={12} className="mb-4">
                {person ? (
                    <Flex vertical gap={2}>
                        <PersonCell
                            person={person}
                            size={48}
                            sub={[person.designation, person.department, person.employeeId].filter(Boolean).join(' · ')}
                        />
                        {summary && (
                            <Typography.Text type="secondary" className="pl-[60px] text-xs" data-member-contact>
                                {summary.email}
                                {summary.shiftText ? ` · Shift ${summary.shiftText}` : ''}
                            </Typography.Text>
                        )}
                    </Flex>
                ) : (
                    <Skeleton.Input active />
                )}
                <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(paths.myTeam(backTab))}>
                    Back to My team
                </Button>
            </Flex>

            {state === 'loading' || !settings.loaded ? (
                <Skeleton active paragraph={{ rows: 8 }} />
            ) : (
                <Flex vertical gap={16}>
                    {hasCheckIn(settings.mode) && (
                        <AttendanceSummary employeeId={employeeId} initialMonth={initialDate.slice(0, 7)} />
                    )}
                    {hasTimesheets(settings.mode) && (
                        <div className="min-w-0">
                            <ManagerTimesheetViewer
                                loadWeek={loadWeek}
                                loadMonth={loadMonth}
                                initialDate={initialDate}
                                weekActions={settings.approvalOn ? weekActions : undefined}
                                reloadKey={reloadKey}
                            />
                        </div>
                    )}
                    {summary && <MemberLists summary={summary} onReview={() => navigate(paths.myTeam('approvals'))} />}
                </Flex>
            )}

            <TimesheetReviewDrawer
                target={target}
                onClose={closeReview}
                onDecided={() => setReloadKey(k => k + 1)}
            />
        </div>
    );
};

export default MemberTimesheetPage;
