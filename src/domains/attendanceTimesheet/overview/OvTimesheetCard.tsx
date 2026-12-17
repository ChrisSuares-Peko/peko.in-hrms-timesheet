// PROTOTYPE-SETUP (Overview, Slice 2; decluttered in Overview v2, Slice 2; ESS design, Slice 2): section 3 —
// "Timesheet" with "Full timesheet".
// "Today: 1h 30m of 8h", the day bar (the Timesheet tab's component), the last 2 entries ("and N
// more"), and "+ Add entry", which opens the entry form (same rules as the Timesheet tab, no hint) in a small modal
// (Overview v5, Slice 1) that closes after a successful add or on Cancel — the card never changes height. The week's status is a small chip ("Week: Draft ·
// auto-submits Fri 16 Oct"). When today can't be edited, a one-line message replaces the button.
// PROTOTYPE-SETUP (Timesheet filing): the chip names the filing period ("Day" / "Week" / "Month") and its automatic
// submission date; the form and the entry lines follow the company's fields (no times in duration-only filing).
// PROTOTYPE-SETUP (Final batch, Slice 3): Submit for the period, with the status line, the auto-save note and the same
// checks as the Timesheet tab (missing details, overlaps, gaps, then checked-in hours not logged — "Submit for
// approval?"); "Review entries" opens the full timesheet on that day.
// PROTOTYPE-SETUP (Timesheet module): today's numbers come from the engine (its week's rules); the amber
// "Not logged: …" chip under the bar; entry lines show their codes ("12301 · 00005", names on hover) while project
// codes are on; Submit on a short period opens "Log the missing time to submit".
// PROTOTYPE-SETUP (Timesheet update): "Submit day / week / month" opens the same popup as the workspace
// (SubmitPeriodModal) — with approval off too (the period is then approved straight away).
import { useRef, useState } from 'react';

import { PlusOutlined } from '@ant-design/icons';
import { Button, Modal, Typography } from 'antd';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';

import { EssCard, EssSectionHeading } from '@src/components/ess/EssUi';
import StatusTag from '@src/components/peko/StatusTag';
import { useAppDispatch } from '@src/hooks/store';
import { entryMins, entryTimeText, formatDuration, isTimed, locationChip, usesTimes } from '@src/prototype/rules/attendance';
import { gapChip } from '@src/prototype/rules/timesheetEngine';
import { PERIOD_NOUN, periodKind } from '@src/prototype/rules/timesheetFiling';
import { codeNames, codeText } from '@src/prototype/rules/timesheetProjects';
import { showToast } from '@src/slices/apiSlice';

import { addEntry, submitWeek } from '../api';
import { WEEK_STATUS } from '../components/format';
import { useAtsScope } from '../hooks/useAtsScope';
import { BarTrack } from '../timesheet/DayRows';
import EntryForm, { EntryFormValue } from '../timesheet/EntryForm';
import SubmitPeriodModal from '../timesheet/SubmitPeriodModal';
import { periodWord, submitPopupOf } from '../timesheet/submitPopup';
import { statusLine, submitNote } from '../timesheet/WeekStatusCard';
import type { AtsMode, TimesheetWeekView } from '../types';

const { Text } = Typography;

const SHOWN_ENTRIES = 2;

/** The period chip: "Week: Draft · auto-submits Fri 16 Oct" / "Month: Submitted" / "Day: Change pending" / … */
export const weekChip = (week: TimesheetWeekView): { text: string; color?: string; className?: string } => {
    const { period, frequency } = week.filing;
    const noun = PERIOD_NOUN[periodKind(period.start, period.end, frequency)];
    const name = noun.charAt(0).toUpperCase() + noun.slice(1);
    const { status } = week.week;
    // PROTOTYPE-SETUP (Timesheet update): approval off — submitted periods are approved straight away.
    if (!week.approvalEnabled && status !== 'DRAFT') return { text: `${name}: Submitted (no approval)` };
    if (status === 'DRAFT') {
        const on = week.filing.autoSubmitOn;
        return { text: `${name}: Draft${on ? ` · auto-submits ${dayjs(on).format('ddd D MMM')}` : ''}` };
    }
    return { text: `${name}: ${WEEK_STATUS[status].label}`, color: WEEK_STATUS[status].color };
};

const OvTimesheetCard = ({
    week,
    mode,
    today,
    onWeek,
    fullPath,
    className,
}: {
    week: TimesheetWeekView;
    mode: AtsMode;
    today: string;
    /** An entry was added: the fresh week. */
    onWeek: (next: TimesheetWeekView) => void;
    /** The Timesheet tab, opened on today. */
    fullPath: string;
    className?: string;
}) => {
    const scope = useAtsScope();
    const dispatch = useAppDispatch();
    const [busy, setBusy] = useState(false);
    const [adding, setAdding] = useState(false);
    const [asking, setAsking] = useState(false);
    const submitting = useRef(false);
    const navigate = useNavigate();
    const day = week.days.find(d => d.date === today);
    if (!day) return null;

    const open = week.week.status === 'DRAFT' || week.week.status === 'SENT_BACK';
    const canSubmit = week.editMode !== 'locked' && week.filing.period.start <= today;

    const send = async (v: TimesheetWeekView) => {
        if (submitting.current) return;
        submitting.current = true;
        const { toast } = submitPopupOf(v);
        setBusy(true);
        const res = await submitWeek(scope, v.week.weekStart);
        setBusy(false);
        submitting.current = false;
        if (!res) return;
        setAsking(false);
        onWeek(res);
        dispatch(showToast({ description: toast, variant: 'success' }));
    };
    /** "Review entries": the full timesheet on that day. */
    const reviewDay = (date: string) => {
        setAsking(false);
        navigate(`${fullPath.split('?')[0]}?date=${date}`);
    };

    const editable = week.editMode === 'direct' && !day.locked;
    const shown = day.entries.slice(-SHOWN_ENTRIES);
    const more = day.entries.length - shown.length;
    const chip = weekChip(week);
    const fields = day.fields ?? week.filing.fields;
    const times = usesTimes(fields);
    const { projects } = week.filing;
    const codeOf = (e: (typeof day.entries)[number]) => (projects?.projectsOn && e.projectCode ? codeText(e.projectCode, e.subCode) : '');

    const save = async (value: EntryFormValue) => {
        setBusy(true);
        const res = await addEntry(scope, value);
        setBusy(false);
        if (!res) return false;
        onWeek(res);
        setAdding(false);
        dispatch(showToast({ description: 'Entry added.', variant: 'success' }));
        return true;
    };

    let addArea = (
        <Button icon={<PlusOutlined />} className="self-start" onClick={() => setAdding(true)}>
            Add entry
        </Button>
    );
    if (!editable) addArea = <Text className="text-xs text-[var(--peko-muted)]">Today can’t be edited right now. Open the full timesheet for details.</Text>;

    return (
        // PROTOTYPE-SETUP (Overview v5, Slice 1): the parts keep the card's normal gaps (no spreading to fill the row).
        <EssCard
            label="Today's timesheet"
            heading={<EssSectionHeading title="Timesheet" link={{ to: fullPath, text: 'Full timesheet' }} />}
            className={className}
        >
            <div>
                <Text className="block text-base text-[var(--peko-text)]">
                    <span className="text-[var(--peko-muted)]">Today:</span> <span className="font-medium">{formatDuration(day.loggedMinutes)}</span>
                    {day.expectedMinutes ? <span className="text-[var(--peko-muted)]"> of {formatDuration(day.expectedMinutes)}</span> : null}
                </Text>
                <div className="mt-3">
                    {/* PROTOTYPE-SETUP (Final batch, Slice 4): the bar only (no thin meter under it). */}
                    <BarTrack day={day} mode={mode} />
                </div>
                {(day.gaps?.length ?? 0) > 0 && (
                    <StatusTag color="warning" className="!m-0 mt-2" data-gap-chip title={day.gaps.map(g => g.text).join(', ')}>
                        {gapChip(day.gaps)}
                    </StatusTag>
                )}
            </div>
            {shown.length ? (
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {shown.map(e => (
                        <li key={e.id} className={`grid ${times ? 'grid-cols-[136px_52px_minmax(0,1fr)]' : 'grid-cols-[52px_minmax(0,1fr)]'} items-baseline gap-2 text-sm`}>
                            {times && (
                                <span className={`tabular-nums ${isTimed(e) ? 'text-[var(--peko-text)]' : 'italic text-[var(--peko-muted)]'}`}>
                                    {entryTimeText(e)}
                                </span>
                            )}
                            <span className="tabular-nums text-[var(--peko-muted)]">{formatDuration(entryMins(e))}</span>
                            <span
                                className="truncate text-[var(--peko-text)]"
                                title={[locationChip(e.location, e.client), codeOf(e) && codeNames(projects, e.projectCode, e.subCode), e.description].filter(Boolean).join(' · ')}
                            >
                                <span className="text-[var(--peko-muted)]" data-location-chip>
                                    {locationChip(e.location, e.client)} ·{' '}
                                </span>
                                {codeOf(e) && (
                                    <span className="font-mono text-xs text-[var(--peko-muted)]" data-project-code>
                                        {codeOf(e)} ·{' '}
                                    </span>
                                )}
                                {e.description}
                            </span>
                        </li>
                    ))}
                    {more > 0 && <li className="text-xs text-[var(--peko-muted)]">and {more} more</li>}
                </ul>
            ) : (
                <Text className="text-sm text-[var(--peko-muted)]">Nothing logged today yet.</Text>
            )}
            <div className="flex flex-wrap items-center gap-2">
                {addArea}
                {canSubmit && (
                    <Button type="primary" disabled={busy} loading={busy && !adding} onClick={() => setAsking(true)} data-ov-submit>
                        Submit {periodWord(week)}
                    </Button>
                )}
            </div>
            <div className="flex flex-col gap-1">
                <StatusTag color={chip.color} className={`!m-0 self-start px-3 py-0.5 text-xs ${chip.className ?? ''}`}>
                    {chip.text}
                </StatusTag>
                <Text className="text-xs text-[var(--peko-muted)]" data-ov-status-line>
                    {statusLine(week, today)}
                </Text>
                {canSubmit && <Text className="text-[11px] leading-4 text-[var(--peko-muted)]">{submitNote(!open, week.approvalEnabled)}</Text>}
            </div>
            <SubmitPeriodModal view={asking ? week : null} busy={busy} onConfirm={send} onReview={reviewDay} onClose={() => setAsking(false)} />
            <Modal
                open={adding && editable}
                title={`Add entry · Today, ${dayjs(today).format('ddd D MMM')}`}
                footer={null}
                width={520}
                centered
                destroyOnHidden
                onCancel={() => setAdding(false)}
            >
                <div className="pt-2">
                    <EntryForm
                        date={today}
                        others={day.entries}
                        fields={day.fields ?? fields}
                        projectCodes={week.filing.projectCodes}
                        overlapAllowed={day.rules?.tsOverlap ?? true}
                        projectSettings={week.filing.projects}
                        defaultPlace={week.mode === 'both' ? day.attendance.inPlace ?? null : null}
                        quick
                        compact
                        hideHint
                        multilineDescription
                        busy={busy}
                        onSave={save}
                        onCancel={() => setAdding(false)}
                    />
                </div>
            </Modal>
        </EssCard>
    );
};

export default OvTimesheetCard;
