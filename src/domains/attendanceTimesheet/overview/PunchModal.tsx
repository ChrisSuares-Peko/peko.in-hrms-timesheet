// PROTOTYPE-SETUP (Attendance module): the check-in / check-out popup (ESS Overview and ESS Attendance → Today).
//   shows ........ the current time large and the date; check-out: "{Day, date} shift · {shift}" and "Checked in at …"
//   buttons ...... Edit time (left; only when HR allows editing that action) · Cancel · Check in / Check out
//   check-in ..... "Working from": the company's work locations (Office first); one that asks for a name needs it.
//                  Edit time: only earlier than now. A night-shift check-in after midnight says which shift it counts to.
//   check-out .... Edit time: the date (shift day to today) and the time; after the check-in, not later than now.
//   forgotten .... an earlier shift never checked out: a banner; with editing on, Edit time is pre-filled with the shift
//                  end on the day it ends; with editing off (or older than the window) it records now.
import { useEffect, useState } from 'react';

import { Alert, Button, DatePicker, Flex, Input, Modal, Radio, TimePicker, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';

import { displayTime } from '../components/format';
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
        setLocation(t.workingFrom?.location ?? p.locations[0]?.id ?? 'OFFICE');
        setClient(t.workingFrom?.client ?? '');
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
    const needName = isIn && Boolean(loc?.ask) && !client.trim();
    const shiftDay = forgotten?.date ?? t.sessionDate;
    const checkInAt = forgotten?.checkIn ?? t.checkIn;
    // Edited check-in: only earlier than now. Edited check-out: not later than now.
    const at = edit ? dayjs(`${(isIn ? nowD : date).format('YYYY-MM-DD')}T${time.format('HH:mm')}`) : nowD;
    const tooLate = edit && at.isAfter(nowD, 'minute');
    const title = isIn ? 'Check in' : 'Check out';
    let editHint = isIn
        ? 'Only an earlier time. It’s shown next to the time you checked in, and your approvers and HR are told.'
        : 'After your check-in and any break. It’s shown next to the time you checked out, and your approvers and HR are told.';
    if (tooLate) editHint = `The ${isIn ? 'check-in' : 'check-out'} time can’t be later than now.`;
    const confirm = () =>
        onConfirm({
            ...(edit ? { at: time.format('HH:mm'), ...(isIn ? {} : { date: date.format('YYYY-MM-DD') }) } : {}),
            ...(isIn ? { location, ...(loc?.ask ? { client: client.trim() } : {}) } : {}),
        });

    return (
        <Modal
            open
            title={title}
            onCancel={onCancel}
            destroyOnHidden
            footer={
                <Flex justify="space-between" align="center" gap={8}>
                    {canEdit && !edit ? (
                        <Button type="link" className="!px-0" onClick={() => setEdit(true)} data-edit-time>
                            Edit time
                        </Button>
                    ) : (
                        <span />
                    )}
                    <Flex gap={8}>
                        <Button onClick={onCancel}>Cancel</Button>
                        <Button type="primary" danger onClick={confirm} loading={busy} disabled={busy || needName || tooLate} data-punch-confirm>
                            {title}
                        </Button>
                    </Flex>
                </Flex>
            }
            data-punch-modal={kind}
        >
            <Flex vertical gap={12}>
                {forgotten && (
                    <Alert
                        type="warning"
                        showIcon
                        data-forgotten
                        message={`You didn’t check out of your ${dayLong(forgotten.date)} shift (${forgotten.shiftText}).`}
                        description={forgotten.note}
                    />
                )}
                <Flex vertical align="center" gap={0} className="py-2">
                    <Text className="text-4xl font-semibold tabular-nums" data-punch-now>
                        {displayTime(nowD.format('HH:mm'))}
                    </Text>
                    <Text type="secondary">{nowD.format('dddd, D MMMM')}</Text>
                </Flex>
                {!isIn && (
                    <Flex vertical gap={2} className="rounded-lg bg-[var(--peko-surface-2,#F7F7F8)] px-3 py-2">
                        <Text className="text-sm">
                            {dayLong(shiftDay)} shift · {forgotten?.shiftText ?? t.shiftText}
                        </Text>
                        {checkInAt && <Text type="secondary" className="text-xs">Checked in at {displayTime(checkInAt)}</Text>}
                    </Flex>
                )}
                {isIn && t.nightNote && <Alert type="info" showIcon message={t.nightNote} data-night-note />}
                {isIn && p.locations.length > 0 && (
                    <Flex vertical gap={6}>
                        <Text className="text-[13px] font-medium">Working from</Text>
                        <Radio.Group value={location} onChange={e => setLocation(e.target.value)} optionType="button" options={p.locations.map(l => ({ value: l.id, label: l.name }))} aria-label="Working from" />
                        {loc?.ask && <Input value={client} onChange={e => setClient(e.target.value.slice(0, 60))} placeholder={`Name (${loc.name})`} aria-label={`${loc.name} name`} status={needName ? 'error' : undefined} />}
                    </Flex>
                )}
                {edit && (
                    <Flex vertical gap={6} data-edit-fields>
                        <Text className="text-[13px] font-medium">{isIn ? 'Check-in time' : 'Check-out date and time'}</Text>
                        <Flex gap={8} wrap="wrap">
                            {!isIn && (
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
                        <Text type={tooLate ? 'danger' : 'secondary'} className="text-xs">
                            {editHint}
                        </Text>
                    </Flex>
                )}
            </Flex>
        </Modal>
    );
};

export default PunchModal;
