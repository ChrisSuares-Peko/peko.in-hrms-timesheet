// PROTOTYPE-SETUP (Attendance module): Payroll → Attendance tabs (HR / Admin), read-only — HR changes attendance only
// through disputes (Requests) and the bulk upload.
//   DailyLog ......... date navigation, department, search, a multi-select Status dropdown with counts (Present · Late ·
//                      Half day · Absent · On leave · Yet to check in · Left early · Missing check-out · Auto checked out;
//                      nothing ticked = everyone; a person matches any ticked status) and chips; Employee ·
//                      Shift · Check-in · Check-out · Breaks · Hours · Location · Status · View
//   MonthlySummary ... Calendar / Table (remembered), month navigation ("Month to date"), department. Calendar: the month
//                      grid (codes, auto dot, edited hover, Late · Early · Missing). Table: Employee · Shift · Working days
//                      · Present · Late · Left early · Missing check-out · Auto check-outs · Half days · Absent · On leave ·
//                      Holidays · Worked on off days · Leave deducted · LOP days · Payable days
//   ShiftSchedule .... Employee · Department · Shift · Weekly off · Since (read-only; offboarded people left out)
//   DayRecordModal ... the day's times, breaks, locations, disputes and audit trail
import { type ReactNode, useCallback, useEffect, useState } from 'react';

import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Button, DatePicker, Empty, Flex, Input, Modal, Segmented, Select, Skeleton, Table, Tooltip, Typography } from 'antd';
import dayjs from 'dayjs';

import MultiSelect from '@src/components/peko/MultiSelect';
import StatusTag from '@src/components/peko/StatusTag';
import { DAY_STATUS_LABEL, addMonths } from '@src/prototype/rules/attendance';
import { editedNote } from '@src/prototype/rules/attendanceEngine';
import { matchesAny } from '@src/prototype/rules/multiSelect';

import { getAdminAttendanceDay, getAdminAttendanceMonth, getAdminDayRecord, getWorkSchedule } from '../../api';
import { DAY_STATUS_COLOR, displayTime, displayTimeOn, formatDuration } from '../../components/format';
import type { AdminAttendanceDay, AdminAttendanceMonth, AdminDayFilter, AdminDayRecord, DayStatus, Weekday, WorkScheduleView } from '../../types';
import { usePayrollScope } from '../usePayrollAts';

const { Text } = Typography;

const FILTER_LABEL: Record<Exclude<AdminDayFilter, 'all'>, string> = {
    present: 'Present',
    late: 'Late',
    half: 'Half day',
    absent: 'Absent',
    leave: 'On leave',
    yet: 'Yet to check in',
    early: 'Left early',
    missing: 'Missing check-out',
    auto: 'Auto checked out',
};

const statusText = (status: DayStatus, label: string) => (label && !['present', 'late', 'absent', 'half-day', 'left-early', 'missing-check-out'].includes(status) ? label : DAY_STATUS_LABEL[status] || '—');

/** "6:30 PM (auto)" / "Missing" / "—". */
const outText = (d: { checkOut: string | null; outDays: number; auto?: boolean; status: DayStatus }) => {
    if (d.checkOut) return `${displayTimeOn(d.checkOut, d.outDays)}${d.auto ? ' (auto)' : ''}`;
    return d.status === 'missing-check-out' ? 'Missing' : '—';
};

const Edited = ({ text }: { text: string }) => (text ? <span className="block text-[11px] text-[var(--peko-muted)]">{text}</span> : null);

// ---- day record ---------------------------------------------------------------------------------------------------

export type RecordLoader = (employeeId: number, date: string) => Promise<AdminDayRecord | null | undefined | false>;

export const DayRecordModal = ({ target, onClose, load }: { target: { employeeId: number; date: string } | null; onClose: () => void; load?: RecordLoader }) => {
    const scope = usePayrollScope();
    const [rec, setRec] = useState<AdminDayRecord | null>(null);
    useEffect(() => {
        setRec(null);
        if (target) (load ? load(target.employeeId, target.date) : getAdminDayRecord(scope, target.employeeId, target.date)).then(res => res && setRec(res));
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the loader is fixed for the page
    }, [scope, target]);
    if (!target) return null;
    const d = rec?.day;
    return (
        <Modal open title={rec ? `${rec.employee.name} · ${dayjs(rec.date).format('dddd, D MMMM')}` : 'Day record'} onCancel={onClose} footer={<Button onClick={onClose}>Close</Button>} width={640} destroyOnHidden>
            {!rec || !d ? (
                <Skeleton active />
            ) : (
                <Flex vertical gap={12} data-day-record>
                    <Flex gap={8} align="center" wrap="wrap">
                        <StatusTag color={DAY_STATUS_COLOR[d.status]}>{statusText(d.status, d.label ?? '')}</StatusTag>
                        <Text type="secondary" className="text-xs">
                            Shift {d.shiftText ?? '—'}
                            {rec.source === 'upload' ? ` · Uploaded${rec.uploadFile ? ` (${rec.uploadFile})` : ''}` : ''}
                            {rec.source === 'correction' ? ' · Changed by an approved dispute' : ''}
                        </Text>
                    </Flex>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                        <span data-record-in>
                            Check-in: {d.checkIn ? displayTime(d.checkIn) : '—'}
                            {d.inLocationText ? ` · ${d.inLocationText}` : ''}
                            <Edited text={editedNote('in', d.inEdited)} />
                        </span>
                        <span data-record-out>
                            Check-out: {outText(d)}
                            {d.outLocationText ? ` · ${d.outLocationText}` : ''}
                            <Edited text={editedNote('out', d.outEdited)} />
                        </span>
                        <span>Hours: {d.checkOut ? formatDuration(d.minutesAtWork) : '—'}</span>
                        <span>Breaks: {d.breaks.length ? d.breaks.map(b => `${displayTime(b.start)}–${b.end ? displayTime(b.end) : 'now'}`).join(', ') : '—'}</span>
                    </div>
                    {rec.locations.length > 1 && <Text className="text-sm">Locations: {rec.locations.map(l => `${l.name}${l.client ? ` (${l.client})` : ''} from ${displayTime(l.at)}`).join(' → ')}</Text>}
                    {rec.disputes.length > 0 && (
                        <Flex vertical gap={4}>
                            <Text strong>Disputes</Text>
                            {rec.disputes.map(x => (
                                <Text key={x.id} className="text-sm">
                                    {dayjs(x.at).format('D MMM')}: {x.recorded.checkIn ? displayTime(x.recorded.checkIn) : '—'}–{x.recorded.checkOut ? displayTime(x.recorded.checkOut) : '—'} →{' '}
                                    {x.requested.checkIn ? displayTime(x.requested.checkIn) : '—'}–{x.requested.checkOut ? displayTime(x.requested.checkOut) : '—'} · {x.statusLabel} · “{x.reason}”
                                </Text>
                            ))}
                        </Flex>
                    )}
                    <Flex vertical gap={4}>
                        <Text strong>Audit trail</Text>
                        {rec.audit.length ? (
                            <Table
                                rowKey={(_, i) => String(i)}
                                size="small"
                                pagination={false}
                                dataSource={rec.audit}
                                columns={[
                                    { title: 'When', key: 'at', render: (_, a) => dayjs(a.at).format('D MMM, h:mm A') },
                                    { title: 'Who', dataIndex: 'by' },
                                    { title: 'What', dataIndex: 'field' },
                                    { title: 'Change', key: 'c', render: (_, a) => `${a.before ?? '—'} → ${a.after ?? '—'}` },
                                    { title: 'Why', dataIndex: 'why' },
                                ]}
                            />
                        ) : (
                            <Text type="secondary" className="text-sm">
                                No changes recorded.
                            </Text>
                        )}
                    </Flex>
                </Flex>
            )}
        </Modal>
    );
};

// ---- daily log ----------------------------------------------------------------------------------------------------

export const DailyLog = ({ reloadKey }: { reloadKey: number }) => {
    const scope = usePayrollScope();
    const [date, setDate] = useState(dayjs().format('YYYY-MM-DD'));
    const [dept, setDept] = useState<string>('');
    const [picked, setPicked] = useState<string[]>([]);
    const [search, setSearch] = useState('');
    const [view, setView] = useState<AdminAttendanceDay | null>(null);
    const [open, setOpen] = useState<{ employeeId: number; date: string } | null>(null);
    useEffect(() => {
        setView(null);
        getAdminAttendanceDay(scope, date, dept || undefined).then(res => res && setView(res));
    }, [scope, date, dept, reloadKey]);
    const q = search.trim().toLowerCase();
    const rows = (view?.rows ?? []).filter(r => matchesAny(picked, r.filters) && (!q || `${r.employee.name} ${r.employee.employeeId}`.toLowerCase().includes(q)));
    return (
        <Flex vertical gap={12} data-daily-log>
            <Flex gap={8} align="center" wrap="wrap">
                <Button icon={<LeftOutlined />} aria-label="Previous day" onClick={() => setDate(d => dayjs(d).subtract(1, 'day').format('YYYY-MM-DD'))} />
                <DatePicker value={dayjs(date)} onChange={d => d && setDate(d.format('YYYY-MM-DD'))} format="ddd D MMM YYYY" allowClear={false} disabledDate={d => d.isAfter(dayjs(), 'day')} aria-label="Date" />
                <Button icon={<RightOutlined />} aria-label="Next day" disabled={date >= dayjs().format('YYYY-MM-DD')} onClick={() => setDate(d => dayjs(d).add(1, 'day').format('YYYY-MM-DD'))} />
                <Select value={dept} onChange={setDept} options={[{ value: '', label: 'All departments' }, ...(view?.departments ?? []).map(x => ({ value: x, label: x }))]} className="!w-[180px]" aria-label="Department" />
                <Input.Search value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or ID" allowClear className="!w-[220px]" aria-label="Search" />
            </Flex>
            <div data-day-filters>
                <MultiSelect
                    label="Status"
                    total={view?.counts.all ?? 0}
                    value={picked}
                    onChange={setPicked}
                    options={(Object.keys(FILTER_LABEL) as (keyof typeof FILTER_LABEL)[]).map(f => ({ key: f, label: FILTER_LABEL[f], count: view?.counts[f] ?? 0 }))}
                    extra={
                        picked.length > 0 && view ? (
                            <Text type="secondary" className="text-xs">
                                {rows.length} of {view.rows.length} employees
                            </Text>
                        ) : null
                    }
                />
            </div>
            <Table
                rowKey={r => r.employee.id}
                size="small"
                loading={!view}
                pagination={{ pageSize: 25, hideOnSinglePage: true }}
                scroll={{ x: 1100 }}
                dataSource={rows}
                locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No one matches." /> }}
                columns={[
                    {
                        title: 'Employee',
                        key: 'e',
                        render: (_, r) => (
                            <Flex vertical>
                                <Text strong>{r.employee.name}</Text>
                                <Text type="secondary" className="text-xs">
                                    {r.employee.employeeId} · {r.employee.department}
                                </Text>
                            </Flex>
                        ),
                    },
                    { title: 'Shift', dataIndex: 'shiftText', render: v => <Text className="whitespace-nowrap text-xs">{v}</Text> },
                    {
                        title: 'Check-in',
                        key: 'in',
                        render: (_, r) => (
                            <>
                                {r.checkIn ? displayTime(r.checkIn) : '—'}
                                <Edited text={editedNote('in', r.inEdited)} />
                            </>
                        ),
                    },
                    {
                        title: 'Check-out',
                        key: 'out',
                        render: (_, r) => {
                            if (r.status === 'missing-check-out') return <StatusTag color="error">Missing</StatusTag>;
                            if (!r.checkOut) return r.checkIn ? <Text type="secondary">Still in</Text> : '—';
                            return (
                                <>
                                    {displayTimeOn(r.checkOut, r.outDays)}
                                    {r.auto ? ' (auto)' : ''}
                                    <Edited text={editedNote('out', r.outEdited)} />
                                </>
                            );
                        },
                    },
                    { title: 'Breaks', key: 'b', render: (_, r) => (r.breakMinutes ? formatDuration(r.breakMinutes) : '—') },
                    { title: 'Hours', key: 'h', render: (_, r) => (r.minutesAtWork ? formatDuration(r.minutesAtWork) : '—') },
                    { title: 'Location', dataIndex: 'location', render: v => v || '—' },
                    { title: 'Status', key: 's', render: (_, r) => <StatusTag color={DAY_STATUS_COLOR[r.status]}>{statusText(r.status, r.label)}</StatusTag> },
                    {
                        title: '',
                        key: 'v',
                        fixed: 'right',
                        width: 80,
                        render: (_, r) => (
                            <Button size="small" onClick={() => setOpen({ employeeId: r.employee.id, date })}>
                                View
                            </Button>
                        ),
                    },
                ]}
            />
            <DayRecordModal target={open} onClose={() => setOpen(null)} />
        </Flex>
    );
};

// ---- monthly summary ----------------------------------------------------------------------------------------------

const CODE: Partial<Record<DayStatus, string>> = {
    present: 'P',
    late: 'L',
    'left-early': 'E',
    'missing-check-out': 'M',
    'half-day': '½',
    absent: 'A',
    'on-leave': 'Lv',
    holiday: 'H',
    'worked-off-day': 'W',
    'not-on-ess': '·',
};
const LOOK: Record<string, string> = {
    P: 'bg-[var(--peko-success-bg)] text-[var(--peko-success-ink)]',
    L: 'bg-[#FFFAEB] text-[var(--peko-warning-ink)]',
    E: 'bg-[#FFFAEB] text-[var(--peko-warning-ink)]',
    M: 'bg-[var(--peko-error-bg)] text-[var(--peko-error-ink)]',
    '½': 'bg-[#FFF4ED] text-[#C4320A]',
    A: 'bg-[var(--peko-error-bg)] text-[var(--peko-error-ink)]',
    Lv: 'bg-[#F4F3FF] text-[#5925DC]',
    H: 'bg-[#ECFDFF] text-[#0E7090]',
    W: 'bg-[#EEF4FF] text-[#3538CD]',
    In: 'bg-[#EFF8FF] text-[#175CD3]',
    '·': 'text-[var(--peko-muted)]',
};
const codeOf = (d: { status: DayStatus; open: boolean }) => {
    if (d.status === 'missing-check-out') return 'M';
    if (d.open) return 'In';
    return CODE[d.status] ?? '';
};
type SummaryView = 'calendar' | 'table';
const SUMMARY_VIEW_KEY = 'peko-attendance-summary-view';
const readSummaryView = (): SummaryView => {
    try {
        return window.localStorage.getItem(SUMMARY_VIEW_KEY) === 'table' ? 'table' : 'calendar';
    } catch {
        return 'calendar';
    }
};

export const SUMMARY_LEGEND = 'P present · L late · E left early · M missing check-out · ½ half day · A absent · Lv leave · H holiday · W worked on an off day · “·” not on ESS · a dot = checked out automatically';

interface MonthlySummaryProps {
    reloadKey?: number;
    /** Defaults to Payroll's month (every employee, with the department filter). */
    loadMonth?: (month: string, dept?: string) => Promise<AdminAttendanceMonth | null | undefined | false>;
    loadRecord?: RecordLoader;
    /** Department filter (Payroll only; My team has none). */
    showDept?: boolean;
    /** Buttons at the end of the bar (My team's "Download attendance report"). */
    actions?: ReactNode;
    onLoaded?: (view: AdminAttendanceMonth) => void;
    emptyText?: string;
}

/**
 * PROTOTYPE-SETUP (Attendance module): the Monthly summary — Payroll → Attendance, and My team → Team attendance for
 * the manager's team (same component and views, no department filter).
 */
export const MonthlySummary = ({ reloadKey = 0, loadMonth, loadRecord, showDept = true, actions, onLoaded, emptyText = 'No one was employed this month.' }: MonthlySummaryProps) => {
    const scope = usePayrollScope();
    const [month, setMonth] = useState(dayjs().format('YYYY-MM'));
    const [dept, setDept] = useState('');
    const [kind, setKind] = useState<SummaryView>(readSummaryView);
    const [view, setView] = useState<AdminAttendanceMonth | null>(null);
    const [open, setOpen] = useState<{ employeeId: number; date: string } | null>(null);
    const load = useCallback(() => {
        setView(null);
        (loadMonth ? loadMonth(month, dept || undefined) : getAdminAttendanceMonth(scope, month, dept || undefined)).then(res => {
            if (!res) return;
            setView(res);
            onLoaded?.(res);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- loaders are fixed for the page
    }, [scope, month, dept]);
    useEffect(() => {
        load();
    }, [load, reloadKey]);
    const changeKind = (k: SummaryView) => {
        setKind(k);
        try {
            window.localStorage.setItem(SUMMARY_VIEW_KEY, k);
        } catch {
            // the choice lasts for this visit
        }
    };
    const thisMonth = dayjs().format('YYYY-MM');
    return (
        <Flex vertical gap={12} data-monthly-summary>
            <Flex gap={8} align="center" wrap="wrap">
                <Segmented<SummaryView>
                    value={kind}
                    onChange={changeKind}
                    options={[
                        { value: 'calendar', label: 'Calendar' },
                        { value: 'table', label: 'Table' },
                    ]}
                    aria-label="Calendar or table"
                />
                <Button icon={<LeftOutlined />} aria-label="Previous month" onClick={() => setMonth(m => addMonths(m, -1))} />
                <Text className="min-w-[120px] text-center font-medium">{dayjs(`${month}-01`).format('MMMM YYYY')}</Text>
                <Button icon={<RightOutlined />} aria-label="Next month" disabled={month >= thisMonth} onClick={() => setMonth(m => addMonths(m, 1))} />
                {view?.monthToDate && <StatusTag color="processing">Month to date</StatusTag>}
                {kind === 'calendar' && (
                    <Tooltip title={SUMMARY_LEGEND}>
                        <Button type="link" size="small" className="!px-1" data-summary-legend>
                            Legend
                        </Button>
                    </Tooltip>
                )}
                {showDept && (
                    <Select value={dept} onChange={setDept} options={[{ value: '', label: 'All departments' }, ...(view?.departments ?? []).map(x => ({ value: x, label: x }))]} className="!w-[180px]" aria-label="Department" />
                )}
                {actions && (
                    <>
                        <span className="flex-1" />
                        {actions}
                    </>
                )}
            </Flex>
            {!view && <Skeleton active paragraph={{ rows: 6 }} />}
            {view && kind === 'calendar' && (
                <div className="overflow-x-auto rounded-lg border border-solid border-[var(--peko-border)] bg-white">
                    <table className="border-collapse text-xs">
                        <thead>
                            <tr>
                                <th className="sticky left-0 z-10 min-w-[180px] bg-white px-3 py-2 text-left font-medium">Employee</th>
                                {view.dates.map(d => (
                                    <th key={d} className={`px-0.5 py-2 text-center font-normal ${d === view.today ? 'font-semibold text-[var(--peko-primary)]' : 'text-[var(--peko-muted)]'}`}>
                                        {dayjs(d).format('dd').charAt(0)}
                                        <br />
                                        {dayjs(d).date()}
                                    </th>
                                ))}
                                <th className="px-2 py-2">Late</th>
                                <th className="px-2 py-2">Early</th>
                                <th className="px-2 py-2">Missing</th>
                            </tr>
                        </thead>
                        <tbody>
                            {view.rows.map(r => (
                                <tr key={r.employee.id} className="border-0 border-t border-solid border-[var(--peko-line)]">
                                    <td className="sticky left-0 z-10 bg-white px-3 py-1.5">
                                        <span className="block text-sm font-medium">{r.employee.name}</span>
                                        <span className="block text-[11px] text-[var(--peko-muted)]">{r.employee.department}</span>
                                    </td>
                                    {r.days.map(d => {
                                        const code = d.date <= view.today || d.status === 'on-leave' ? codeOf(d) : '';
                                        return (
                                            <td key={d.date} className="px-0.5 py-1 text-center">
                                                <Tooltip title={`${dayjs(d.date).format('ddd D MMM')}${d.label ? `: ${d.label}` : ''}${d.edited ? ' · time edited' : ''}${d.auto ? ' · checked out automatically' : ''}`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => setOpen({ employeeId: r.employee.id, date: d.date })}
                                                        className={`h-[22px] w-[26px] cursor-pointer rounded border-0 p-0 text-[10px] font-semibold ${code ? LOOK[code] : 'bg-transparent text-gray-300'}`}
                                                    >
                                                        {code}
                                                        {d.auto && <span className="mx-auto block h-1 w-1 rounded-full bg-current" />}
                                                    </button>
                                                </Tooltip>
                                            </td>
                                        );
                                    })}
                                    <td className="px-2 text-center">{r.late}</td>
                                    <td className="px-2 text-center">{r.early}</td>
                                    <td className="px-2 text-center">{r.missing}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {!view.rows.length && <Text className="block p-4 text-sm text-[var(--peko-muted)]">{emptyText}</Text>}
                </div>
            )}
            {view && kind === 'table' && (
                <Table
                    rowKey={r => r.employee.id}
                    size="small"
                    pagination={{ pageSize: 25, hideOnSinglePage: true }}
                    scroll={{ x: 1500 }}
                    dataSource={view.rows}
                    onRow={r => ({ onClick: () => setOpen({ employeeId: r.employee.id, date: r.days.filter(d => d.date <= view.today).pop()?.date ?? view.dates[0] }), className: 'cursor-pointer' })}
                    columns={[
                        { title: 'Employee', key: 'e', fixed: 'left', render: (_, r) => <Text strong>{r.employee.name}</Text> },
                        { title: 'Shift', dataIndex: 'shiftText', render: v => <Text className="whitespace-nowrap text-xs">{v}</Text> },
                        { title: 'Working days', key: 'wd', render: (_, r) => r.summary.workingDays },
                        { title: 'Present', key: 'p', render: (_, r) => r.summary.present },
                        { title: 'Late', key: 'l', render: (_, r) => r.summary.late },
                        { title: 'Left early', key: 'le', render: (_, r) => r.summary.leftEarly },
                        { title: 'Missing check-out', key: 'm', render: (_, r) => r.summary.missingCheckOut },
                        { title: 'Auto check-outs', key: 'au', render: (_, r) => r.summary.autoCheckOuts },
                        { title: 'Half days', key: 'hd', render: (_, r) => r.summary.halfDays },
                        { title: 'Absent', key: 'a', render: (_, r) => r.summary.absent },
                        { title: 'On leave', key: 'ol', render: (_, r) => r.summary.onLeave },
                        { title: 'Holidays', key: 'ho', render: (_, r) => r.summary.holidays },
                        { title: 'Worked on off days', key: 'w', render: (_, r) => r.summary.workedOffDays },
                        { title: 'Leave deducted', key: 'ld', render: (_, r) => r.summary.leaveDeducted },
                        { title: 'LOP days', key: 'lop', render: (_, r) => r.summary.lopDays },
                        { title: 'Payable days', key: 'pd', render: (_, r) => <Text strong>{r.summary.payableDays}</Text> },
                    ]}
                />
            )}
            <DayRecordModal target={open} onClose={() => setOpen(null)} load={loadRecord} />
        </Flex>
    );
};

// ---- shift schedule -----------------------------------------------------------------------------------------------

const dayShort = (d: Weekday) => d.charAt(0) + d.slice(1, 3).toLowerCase();

export const ShiftSchedule = () => {
    const scope = usePayrollScope();
    const [view, setView] = useState<WorkScheduleView | null>(null);
    const [dept, setDept] = useState('');
    const [search, setSearch] = useState('');
    useEffect(() => {
        getWorkSchedule(scope).then(res => res && setView(res));
    }, [scope]);
    const depts = [...new Set((view?.employees ?? []).map(e => e.employee.department))].sort();
    const q = search.trim().toLowerCase();
    const rows = (view?.employees ?? []).filter(e => (!dept || e.employee.department === dept) && (!q || `${e.employee.name} ${e.employee.employeeId}`.toLowerCase().includes(q)));
    return (
        <Flex vertical gap={12} data-shift-schedule>
            <Text type="secondary" className="text-xs">
                Work days, weekly offs and shift timings are set in Payroll settings → Payroll Cycle → Work days and shifts. A change applies from its date; earlier days keep the shift they had.
            </Text>
            <Flex gap={8} wrap="wrap">
                <Select value={dept} onChange={setDept} options={[{ value: '', label: 'All departments' }, ...depts.map(x => ({ value: x, label: x }))]} className="!w-[180px]" aria-label="Department" />
                <Input.Search value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or ID" allowClear className="!w-[220px]" aria-label="Search" />
            </Flex>
            <Table
                rowKey={r => r.employee.id}
                size="small"
                loading={!view}
                pagination={{ pageSize: 25, hideOnSinglePage: true }}
                dataSource={rows}
                columns={[
                    { title: 'Employee', key: 'e', render: (_, r) => `${r.employee.name} · ${r.employee.employeeId}` },
                    { title: 'Department', key: 'd', render: (_, r) => r.employee.department },
                    { title: 'Shift', dataIndex: 'shiftText' },
                    { title: 'Weekly off', key: 'w', render: (_, r) => r.weeklyOff.map(dayShort).join(', ') || 'None' },
                    { title: 'Since', key: 's', render: (_, r) => (r.since ? dayjs(r.since).format('D MMM YYYY') : 'Always') },
                ]}
            />
        </Flex>
    );
};
