// PROTOTYPE-SETUP (Attendance module): the check-in / check-out popup (ESS Overview and ESS Attendance → Today), in
// this order:
//   1 banner ........ only for a forgotten check-out (an earlier shift never checked out)
//   2 hero card ..... "Checking in at" / "Checking out at", the current time large (tabular), the date, and an "Edit
//                     time" link (only when HR allows editing that action). Check-in light green, check-out grey. Edit
//                     time swaps the hero to Date (check-out only, when more than one date is possible) and Time, with
//                     "Recorded time: {now}. Your approvers and Admin / HR see both times." and "Use the current time".
//   3 facts strip ... Shift ({Day, date} · {shift}); check-out adds Checked in ({time}, {date if not today}) and Time at
//                     work (follows the chosen time)
//   4 Working from .. one card per active work location (icon, 3 across, wraps on a phone, min 44px tall); selected =
//                     red border, red-soft fill; one that asks for a name shows a required name field. Check-in: Office;
//                     check-out: the current location (a change is logged by the server).
//   footer .......... validation above · Cancel · Check in / Check out ("Check in at {time}" when edited)
// Night-shift check-ins after midnight show a blue note saying which shift they count toward.
import { type ReactNode, useEffect, useState } from 'react';

import { BankOutlined, EnvironmentOutlined, HomeOutlined, TeamOutlined } from '@ant-design/icons';
import { Alert, Button, DatePicker, Flex, Input, Modal, TimePicker, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';

import { displayTime, formatDuration } from '../components/format';
import { useNow } from '../ess/ui';
import type { AtsOverview } from '../types';

const { Text } = Typography;

export type PunchKind = 'in' | 'out' | 'previous';

export interface PunchResult {
    at?: string;
    date?: string;
    location?: string;
    client?: string;
}

const dayLong = (iso: string) => dayjs(iso).format('ddd, D MMM');

const LOCATION_ICON: Record<string, ReactNode> = { OFFICE: <BankOutlined />, HOME: <HomeOutlined />, CLIENT: <TeamOutlined /> };

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className="flex min-w-0 flex-col">
        <Text className="text-[11px] text-[var(--peko-muted)]">{label}</Text>
        <Text className="text-[13px] font-medium tabular-nums">{children}</Text>
    </div>
);

const PunchModal = ({
    kind,
    overview,
    busy,
    onCancel,
    onConfirm,
}: {
    kind: PunchKind | null;
    overview: AtsOverview;
    busy: boolean;
    onCancel: () => void;
    onConfirm: (r: PunchResult) => void;
}) => {
    const t = overview.today;
    const p = overview.punch;
    const now = useNow(Boolean(kind), 15000);
    const nowD = dayjs(now);
    const isIn = kind === 'in';
    const forgotten = kind === 'previous' ? t.forgotten : undefined;
    const canEdit = isIn ? p.editIn : p.editOut && (!forgotten || forgotten.inWindow);
    const [edit, setEdit] = useState(false);
    const [time, setTime] = useState<Dayjs>(nowD);
    const [date, setDate] = useState<Dayjs>(nowD);
    const [location, setLocation] = useState<string>('');
    const [client, setClient] = useState('');

    useEffect(() => {
        if (!kind) return;
        // Check-in: Office (the first location). Check-out: where they are now.
        const current = kind === 'in' ? undefined : (forgotten?.location ?? t.currentLocation);
        const first = p.locations.find(l => l.id === 'OFFICE')?.id ?? p.locations[0]?.id ?? 'OFFICE';
        setLocation(current && p.locations.some(l => l.id === current.location) ? current.location : first);
        setClient(current?.client ?? '');
        // A forgotten shift with editing on: pre-filled with the shift end on the day it ends.
        if (forgotten?.prefill && canEdit) {
            setEdit(true);
            setDate(dayjs(forgotten.prefill.date));
            setTime(dayjs(`${forgotten.prefill.date}T${forgotten.prefill.time}`));
        } else {
            setEdit(false);
            setDate(dayjs());
            setTime(dayjs());
        }
    }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!kind) return null;
    const loc = p.locations.find(l => l.id === location);
    const needName = Boolean(loc?.ask) && !client.trim();
    const shiftDay = forgotten?.date ?? t.sessionDate ?? t.date;
    const shift = forgotten?.shiftText ?? t.shiftText;
    const checkInAt = forgotten?.checkIn ?? t.checkIn;
    const inDays = forgotten ? 0 : (t.inDays ?? 0);
    // Edited check-in: only earlier than now. Edited check-out: not later than now.
    const at = edit ? dayjs(`${(isIn ? nowD : date).format('YYYY-MM-DD')}T${time.format('HH:mm')}`) : nowD;
    const tooLate = edit && at.isAfter(nowD, 'minute');
    const inAt = checkInAt ? dayjs(`${shiftDay}T${checkInAt}`).add(inDays, 'day') : null;
    const beforeIn = !isIn && edit && inAt !== null && !at.isAfter(inAt, 'minute');
    const datesPossible = dayjs().startOf('day').diff(dayjs(shiftDay), 'day') >= 1;
    const verb = isIn ? 'Check in' : 'Check out';
    let problem = '';
    if (tooLate) problem = `The ${isIn ? 'check-in' : 'check-out'} time can’t be later than now.`;
    else if (beforeIn) problem = 'The check-out has to be after your check-in.';
    else if (needName && loc) problem = `Add the name for ${loc.name}.`;
    const atText = displayTime(at.format('HH:mm'));
    const confirm = () =>
        onConfirm({
            ...(edit ? { at: time.format('HH:mm'), ...(isIn ? {} : { date: date.format('YYYY-MM-DD') }) } : {}),
            location,
            ...(loc?.ask ? { client: client.trim() } : {}),
        });
    const resetTime = () => {
        setEdit(false);
        setDate(dayjs());
        setTime(dayjs());
    };

    const hero = edit ? (
        <Flex vertical gap={8} data-edit-fields>
            <Text className="text-[13px] font-medium">{isIn ? 'Checking in at' : 'Checking out at'}</Text>
            <Flex gap={8} wrap="wrap">
                {!isIn && datesPossible && (
                    <DatePicker
                        value={date}
                        onChange={d => d && setDate(d)}
                        disabledDate={d => d.isBefore(dayjs(shiftDay), 'day') || d.isAfter(dayjs(), 'day')}
                        format="ddd D MMM"
                        allowClear={false}
                        aria-label="Check-out date"
                    />
                )}
                <TimePicker value={time} onChange={v => v && setTime(v)} format="h:mm A" use12Hours allowClear={false} aria-label={isIn ? 'Check-in time' : 'Check-out time'} />
            </Flex>
            <Text type="secondary" className="text-xs">
                Recorded time: {displayTime(nowD.format('HH:mm'))}. Your approvers and Admin / HR see both times.
            </Text>
            <Button type="link" size="small" className="!h-auto self-start !px-0" onClick={resetTime} data-use-now>
                Use the current time
            </Button>
        </Flex>
    ) : (
        <Flex vertical align="center" gap={0}>
            <Text className="text-[13px] text-[var(--peko-text-2)]">{isIn ? 'Checking in at' : 'Checking out at'}</Text>
            <Text className="!text-[36px] font-semibold leading-tight tabular-nums" data-punch-now>
                {displayTime(nowD.format('HH:mm'))}
            </Text>
            <Text type="secondary" className="text-sm">
                {nowD.format('dddd, D MMMM')}
            </Text>
            {canEdit && (
                <Button type="link" size="small" className="!h-auto !px-0" onClick={() => setEdit(true)} data-edit-time>
                    Edit time
                </Button>
            )}
        </Flex>
    );

    return (
        <Modal
            open
            title={verb}
            onCancel={onCancel}
            destroyOnHidden
            width={480}
            footer={
                <Flex vertical gap={8}>
                    {problem && (
                        <Text type="danger" className="text-left text-xs" data-punch-problem>
                            {problem}
                        </Text>
                    )}
                    <Flex justify="flex-end" gap={8}>
                        <Button onClick={onCancel}>Cancel</Button>
                        <Button type="primary" danger onClick={confirm} loading={busy} disabled={busy || Boolean(problem)} data-punch-confirm>
                            {edit ? `${verb} at ${atText}` : verb}
                        </Button>
                    </Flex>
                </Flex>
            }
            data-punch-modal={kind}
        >
            <Flex vertical gap={12}>
                {forgotten && (
                    <Alert type="warning" showIcon data-forgotten message={`You didn’t check out of your ${dayLong(forgotten.date)} shift (${forgotten.shiftText}).`} description={forgotten.note} />
                )}
                <div className={`rounded-xl px-4 py-4 ${isIn ? 'bg-[var(--peko-success-bg,#ECFDF3)]' : 'bg-[var(--peko-track,#F2F4F7)]'}`} data-punch-hero={isIn ? 'in' : 'out'}>
                    {hero}
                </div>
                <div className="grid grid-cols-2 gap-3 rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] px-3 py-2 sm:grid-cols-3" data-punch-facts>
                    <Fact label="Shift">
                        {dayLong(shiftDay)}
                        {shift ? ` · ${shift}` : ''}
                    </Fact>
                    {!isIn && checkInAt && (
                        <Fact label="Checked in">
                            {displayTime(checkInAt)}
                            {inAt && !inAt.isSame(dayjs(), 'day') ? `, ${inAt.format('ddd D MMM')}` : ''}
                        </Fact>
                    )}
                    {!isIn && inAt && <Fact label="Time at work">{at.isAfter(inAt) ? formatDuration(at.diff(inAt, 'minute')) : '—'}</Fact>}
                </div>
                {isIn && t.nightNote && <Alert type="info" showIcon message={t.nightNote} data-night-note />}
                {p.locations.length > 0 && (
                    <Flex vertical gap={6}>
                        <Text className="text-[13px] font-medium">Working from</Text>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Working from">
                            {p.locations.map(l => {
                                const on = l.id === location;
                                return (
                                    <button
                                        key={l.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={on}
                                        onClick={() => setLocation(l.id)}
                                        className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[var(--peko-radius-inner)] border border-solid px-3 py-2 text-left font-[inherit] text-sm ${
                                            on ? 'border-[var(--peko-primary)] bg-[var(--peko-primary-surface)] font-medium' : 'border-[var(--peko-border)] bg-white'
                                        }`}
                                        data-location={l.id}
                                    >
                                        <span className={on ? 'text-[var(--peko-primary-ink)]' : 'text-[var(--peko-muted)]'}>{LOCATION_ICON[l.id] ?? <EnvironmentOutlined />}</span>
                                        {l.name}
                                    </button>
                                );
                            })}
                        </div>
                        {loc?.ask && <Input value={client} onChange={e => setClient(e.target.value.slice(0, 60))} placeholder={`Name (${loc.name})`} aria-label={`${loc.name} name`} status={needName ? 'error' : undefined} />}
                    </Flex>
                )}
            </Flex>
        </Modal>
    );
};

export default PunchModal;
