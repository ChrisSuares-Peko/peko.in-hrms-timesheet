// PROTOTYPE-SETUP (Timesheet update): the workspace's left column (the prototype's TsDayCard + the submit block).
// One card per day, Mon–Sun: "Mon 14", a tag (dayTag: "2h to log", "Gaps to fill", "Logged", "1h below minimum", …),
// a bar (amber while short, blue when done) and "7h of 9h" (+ "· With manager" while approval is on and the day's
// period is sent). The selected card expands: check-in / check-out and location, or the shift; one "Not logged … ·
// fill" button per gap; "… outside check-in · fix attendance"; "+1h overtime · request it" (or the request's status).
// Under the cards: the selected day's submission period, "Logged X of Y", Submit day / week / month and the line under
// it ("Log 2h more to submit" or the auto-submit text).
import { Button } from 'antd';
import dayjs from 'dayjs';

import { displayTime, formatDuration } from '@src/prototype/rules/attendance';
import { type DayTone, dayTag } from '@src/prototype/rules/timesheetEngine';

import { WEEK_STATUS } from '../components/format';
import type { AtsMode, OvertimeRequest, TimesheetDay, TimesheetWeekView, TsGap } from '../types';
import { outsideChipText, outsideMinutes } from './dayModel';
import { submitBlockOf } from './submitPopup';

const TONE: Record<DayTone, string> = {
    muted: 'text-[var(--peko-muted)]',
    amber: 'text-[#B54708]',
    green: 'text-[#067647]',
    blue: 'text-[#175CD3]',
    red: 'text-[#B42318]',
};

/** The tag's inputs from a loaded day. */
export const dayTagOf = (day: TimesheetDay, today: string, mode: AtsMode) => {
    const a = day.attendance;
    let leaveLabel: string | undefined;
    if (a.status === 'on-leave') leaveLabel = /leave$/i.test(a.label ?? '') ? a.label : `${a.label ?? ''} leave`.trim();
    const holidayOnly = Boolean(day.leaveRows?.some(r => r.kind === 'HOLIDAY')) && day.entries.length === 0;
    let offDay: 'holiday' | 'weekly-off' | undefined;
    if (a.status === 'holiday' || holidayOnly) offDay = 'holiday';
    else if (a.status === 'weekly-off') offDay = 'weekly-off';
    return dayTag({
        date: day.date,
        today,
        target: day.expectedMinutes,
        // A holiday filled by its own row reads "Holiday", not "Done".
        logged: holidayOnly ? 0 : day.loggedMinutes,
        gaps: day.gaps.length,
        rules: day.rules,
        leaveLabel: leaveLabel ? leaveLabel.charAt(0).toUpperCase() + leaveLabel.slice(1) : undefined,
        offDay,
        missingCheckOut: mode === 'both' && a.status === 'missing-check-out',
        atWork: mode === 'both' && day.date === today && !a.checkOut,
    });
};

export interface DayCardsProps {
    weekDates: string[];
    dayOf: (date: string) => TimesheetDay | null;
    /** The day's period (its status). */
    viewOf: (date: string) => TimesheetWeekView | null;
    selected: string;
    today: string;
    mode: AtsMode;
    /** "Shift 9:00 AM – 6:00 PM" (timesheet only). */
    shiftText: string;
    overtimeOf: (day: TimesheetDay) => number;
    overtimeRequestOf: (date: string) => (OvertimeRequest & { statusLabel: string }) | null;
    onPick: (date: string) => void;
    onGap: (date: string, gap: TsGap) => void;
    onFix: (day: TimesheetDay) => void;
    onOvertime: (day: TimesheetDay, minutes: number) => void;
    onSubmit: (view: TimesheetWeekView) => void;
    busy?: boolean;
}

const pill = 'w-full cursor-pointer rounded-md border border-solid px-2 py-1 text-left text-xs';

type DayCardProps = Pick<DayCardsProps, 'today' | 'mode' | 'shiftText' | 'onPick' | 'onGap' | 'onFix' | 'onOvertime'> & {
    day: TimesheetDay;
    period: TimesheetWeekView | null;
    open: boolean;
    overtime: number;
    overtimeRequest: (OvertimeRequest & { statusLabel: string }) | null;
};

const DayCard = ({ day, period, open, today, mode, shiftText, overtime: ot, overtimeRequest: otReq, onPick, onGap, onFix, onOvertime }: DayCardProps) => {
    const tag = dayTagOf(day, today, mode);
    const exp = day.expectedMinutes;
    const got = day.loggedMinutes;
    let pct = 0;
    if (exp) pct = Math.min(100, Math.round((got / exp) * 100));
    else if (got) pct = 100;
    const short = exp - got > 0 && day.date <= today;
    const status = period?.week.status;
    const sent = Boolean(period?.approvalEnabled && status && status !== 'DRAFT');
    const a = day.attendance;
    const outside = day.date <= today ? outsideMinutes(day, mode) : 0;
    let where: string | null = null;
    if (mode === 'both' && a.checkIn) {
        let out = ' · at work now';
        if (a.checkOut) out = ` · Out ${displayTime(a.checkOut)}${a.auto ? ' (auto)' : ''}`;
        else if (a.status === 'missing-check-out') out = ' · Check-out missing';
        where = `In ${displayTime(a.checkIn)}${out}${a.inLocationText ? ` · ${a.inLocationText}` : ''}`;
    } else if (mode === 'timesheet' && exp > 0 && !['weekly-off', 'holiday'].includes(a.status)) where = shiftText;
    return (
        <div
            className={`overflow-hidden rounded-[var(--peko-radius-inner)] border border-solid bg-white ${open ? 'border-[var(--peko-primary,#E11D48)] shadow-sm' : 'border-[var(--peko-border)]'} ${day.date === today ? 'ring-1 ring-[#B2CCFF]' : ''}`}
            data-day-card={day.date}
        >
            <button type="button" className="flex w-full cursor-pointer flex-col gap-1.5 border-0 bg-transparent px-3 py-2 text-left" aria-expanded={open} onClick={() => onPick(day.date)}>
                <span className="flex w-full items-center justify-between gap-2 text-[13px]">
                    <b className="font-medium text-[var(--peko-text)]">{dayjs(day.date).format('ddd D')}</b>
                    <span className={`text-xs ${TONE[tag.tone]}`} data-day-tag>
                        {tag.text}
                    </span>
                </span>
                <span className="block h-1.5 w-full overflow-hidden rounded-full bg-[#F2F4F7]">
                    <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: short ? '#F79009' : '#2E62E8' }} />
                </span>
                <span className="text-xs text-[var(--peko-muted)]">
                    {formatDuration(got)}
                    {exp ? ` of ${formatDuration(exp)}` : ''}
                    {sent && status ? ` · ${WEEK_STATUS[status].label}` : ''}
                </span>
            </button>
            {open && (where || day.gaps.length > 0 || outside > 0 || ot > 0 || otReq) && (
                <div className="flex flex-col gap-1.5 border-0 border-t border-solid border-[var(--peko-border)] px-3 py-2 text-xs text-[var(--peko-muted)]" data-day-card-more>
                    {where && <span>{where}</span>}
                    {day.gaps.map(g => (
                        <button key={g.from} type="button" className={`${pill} border-[#FEDF89] bg-[#FFFAEB] text-[#B54708]`} onClick={() => onGap(day.date, g)} data-gap-fill>
                            Not logged {g.text} · fill
                        </button>
                    ))}
                    {outside > 0 && (
                        <button type="button" className={`${pill} border-[#B2CCFF] bg-[#EFF4FF] text-[#175CD3]`} onClick={() => onFix(day)}>
                            {outsideChipText(day, outside)} · fix attendance
                        </button>
                    )}
                    {ot > 0 && !otReq && (
                        <button type="button" className={`${pill} border-[#FEDF89] bg-[#FFFAEB] text-[#B54708]`} onClick={() => onOvertime(day, ot)}>
                            +{formatDuration(ot)} overtime · request it
                        </button>
                    )}
                    {otReq && <span>Overtime · {otReq.statusLabel}</span>}
                </div>
            )}
        </div>
    );
};

const DayCards = ({
    weekDates,
    dayOf,
    viewOf,
    selected,
    today,
    mode,
    shiftText,
    overtimeOf,
    overtimeRequestOf,
    onPick,
    onGap,
    onFix,
    onOvertime,
    onSubmit,
    busy,
}: DayCardsProps) => {
    const period = viewOf(selected);
    const block = period ? submitBlockOf(period) : null;
    return (
        <div className="flex min-w-0 flex-col gap-2" data-day-cards>
            {weekDates.map(d => {
                const day = dayOf(d);
                if (!day) return <div key={d} className="h-[62px] animate-pulse rounded-lg bg-[#F2F4F7]" />;
                return (
                    <DayCard
                        key={d}
                        day={day}
                        period={viewOf(d)}
                        open={d === selected}
                        today={today}
                        mode={mode}
                        shiftText={shiftText}
                        overtime={overtimeOf(day)}
                        overtimeRequest={overtimeRequestOf(d)}
                        onPick={onPick}
                        onGap={onGap}
                        onFix={onFix}
                        onOvertime={onOvertime}
                    />
                );
            })}
            {period && block && (
                <div className="mt-1 flex flex-col gap-2 rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] bg-white p-3" data-submit-block>
                    <div className="flex items-center gap-2 text-xs">
                        <span className="text-[var(--peko-muted)]">{block.title}</span>
                        <span className="ml-auto font-medium text-[var(--peko-text)]">
                            {formatDuration(block.logged)}
                            {block.target ? ` of ${formatDuration(block.target)}` : ''}
                        </span>
                    </div>
                    <Button type="primary" block onClick={() => onSubmit(period)} loading={busy} data-submit-period-btn>
                        Submit {block.word}
                    </Button>
                    <span className={`text-xs ${block.short ? 'text-[#B54708]' : 'text-[var(--peko-muted)]'}`} data-submit-line>
                        {block.line}
                    </span>
                </div>
            )}
        </div>
    );
};

export default DayCards;
