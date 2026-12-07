// PROTOTYPE-SETUP (Attendance module): Payroll settings → Payroll Cycle → Work days and shifts. The company's shift and
// weekly offs, and any employee's own shift, from a date (today or later): a change applies from its date and earlier
// days keep the shift they had. Changes that haven't started yet can be removed. Payroll → Attendance → Shift
// schedule shows the result read-only.
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Button, Card, Checkbox, DatePicker, Flex, Modal, Select, Table, TimePicker, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';

import StatusTag from '@src/components/peko/StatusTag';
import { useAppDispatch } from '@src/hooks/store';
import { WEEKDAYS, shiftText } from '@src/prototype/rules/attendance';
import { showToast } from '@src/slices/apiSlice';

import { CardTitle } from './settingsUi';
import { addCompanyShift, addEmployeeShift, getWorkSchedule, removeShiftChange } from '../../api';
import type { ShiftEntryInput, Weekday, WorkScheduleView } from '../../types';
import { usePayrollScope } from '../usePayrollAts';

const { Text } = Typography;

const dayShort = (d: Weekday) => d.charAt(0) + d.slice(1, 3).toLowerCase();
const offText = (w: Weekday[]) => (w.length ? w.map(dayShort).join(', ') : 'None');
const fmt = (iso: string) => dayjs(iso).format('ddd D MMM YYYY');

interface Draft {
    employeeId: number | null;
    from: Dayjs;
    start: Dayjs;
    end: Dayjs;
    weeklyOff: Weekday[];
}

const WorkScheduleCard = () => {
    const dispatch = useAppDispatch();
    const scope = usePayrollScope();
    const [view, setView] = useState<WorkScheduleView | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [saving, setSaving] = useState(false);
    const load = useCallback(() => getWorkSchedule(scope).then(res => res && setView(res)), [scope]);
    useEffect(() => {
        load();
    }, [load]);
    const company = useMemo(() => {
        if (!view) return null;
        const past = view.company.filter(c => c.from <= view.today);
        return past[past.length - 1] ?? view.company[0] ?? null;
    }, [view]);
    if (!view || !company) return null;

    const open = (employeeId: number | null) => {
        const cur = employeeId ? view.employees.find(e => e.employee.id === employeeId) : null;
        const base = cur ?? company;
        setDraft({ employeeId, from: dayjs().add(1, 'day'), start: dayjs(base.shift.start, 'HH:mm'), end: dayjs(base.shift.end, 'HH:mm'), weeklyOff: [...base.weeklyOff] });
    };
    const save = async () => {
        if (!draft) return;
        const body: ShiftEntryInput = { from: draft.from.format('YYYY-MM-DD'), shift: { start: draft.start.format('HH:mm'), end: draft.end.format('HH:mm') }, weeklyOff: draft.weeklyOff };
        setSaving(true);
        const res = draft.employeeId ? await addEmployeeShift(scope, draft.employeeId, body) : await addCompanyShift(scope, body);
        setSaving(false);
        if (!res) return;
        setView(res);
        setDraft(null);
        dispatch(showToast({ variant: 'success', description: `Shift change saved. It applies from ${fmt(body.from)}.` }));
    };
    const remove = async (employeeId: number | null, from: string) => {
        const res = await removeShiftChange(scope, { employeeId, from });
        if (res) setView(res);
    };
    const upcomingCompany = view.company.filter(c => c.from > view.today);
    const own = view.employees.filter(e => e.own.length);
    const draftShift = draft ? { start: draft.start.format('HH:mm'), end: draft.end.format('HH:mm') } : null;

    return (
        <Card
            size="small"
            className="mt-4"
            title={
                <CardTitle
                    title="Work days and shifts"
                    tip="Each employee’s shift and weekly offs, used for late marks, half days, absences, hours targets, leave day counts and overtime. A change applies from its date (today or later); earlier days keep the shift they had. An end time at or before the start means the shift ends the next day (a night shift)."
                />
            }
            data-work-schedule
        >
            <Flex vertical gap={16}>
                <Flex align="center" justify="space-between" gap={12} wrap="wrap">
                    <Flex vertical gap={2}>
                        <Text className="font-medium">Company shift</Text>
                        <Text type="secondary" className="text-xs" data-company-shift>
                            {shiftText(company.shift)} · Weekly off: {offText(company.weeklyOff)}
                        </Text>
                    </Flex>
                    <Button onClick={() => open(null)}>Change company shift</Button>
                </Flex>
                {upcomingCompany.map(c => (
                    <Flex key={c.from} align="center" gap={8} wrap="wrap">
                        <StatusTag color="processing" className="!m-0">
                            From {fmt(c.from)}
                        </StatusTag>
                        <Text className="text-sm">
                            {shiftText(c.shift)} · Weekly off: {offText(c.weeklyOff)}
                        </Text>
                        <Button type="link" size="small" danger onClick={() => remove(null, c.from)}>
                            Remove
                        </Button>
                    </Flex>
                ))}
                <Flex align="center" justify="space-between" gap={12} wrap="wrap">
                    <Text className="font-medium">Employees with their own shift</Text>
                    <Button onClick={() => open(view.employees[0]?.employee.id ?? null)} disabled={!view.employees.length}>
                        Change an employee’s shift
                    </Button>
                </Flex>
                {own.length ? (
                    <Table
                        rowKey={r => r.employee.id}
                        size="small"
                        pagination={false}
                        scroll={{ x: 640 }}
                        dataSource={own}
                        columns={[
                            { title: 'Employee', key: 'e', render: (_, r) => `${r.employee.name} · ${r.employee.employeeId}` },
                            { title: 'Shift now', dataIndex: 'shiftText' },
                            { title: 'Weekly off', key: 'w', render: (_, r) => offText(r.weeklyOff) },
                            {
                                title: 'Upcoming',
                                key: 'u',
                                render: (_, r) =>
                                    r.upcoming.length ? (
                                        <Flex vertical gap={2}>
                                            {r.upcoming.map(u => (
                                                <Flex key={u.from} align="center" gap={6}>
                                                    <Text className="text-xs">
                                                        {fmt(u.from)}: {shiftText(u.shift)}
                                                    </Text>
                                                    <Button type="link" size="small" danger className="!px-0" onClick={() => remove(r.employee.id, u.from)}>
                                                        Remove
                                                    </Button>
                                                </Flex>
                                            ))}
                                        </Flex>
                                    ) : (
                                        <Text type="secondary">—</Text>
                                    ),
                            },
                        ]}
                    />
                ) : (
                    <Text type="secondary" className="text-xs">
                        Everyone works the company shift.
                    </Text>
                )}
            </Flex>
            <Modal
                open={Boolean(draft)}
                title={draft?.employeeId ? 'Change an employee’s shift' : 'Change the company shift'}
                okText="Save shift change"
                onOk={save}
                confirmLoading={saving}
                onCancel={() => setDraft(null)}
                destroyOnHidden
            >
                {draft && (
                    <Flex vertical gap={12}>
                        {draft.employeeId !== null && (
                            <Flex vertical gap={4}>
                                <Text className="text-[13px] font-medium">Employee</Text>
                                <Select
                                    showSearch
                                    optionFilterProp="label"
                                    value={draft.employeeId}
                                    onChange={employeeId => setDraft({ ...draft, employeeId })}
                                    options={view.employees.map(e => ({ value: e.employee.id, label: `${e.employee.name} · ${e.employee.employeeId}` }))}
                                    aria-label="Employee"
                                />
                            </Flex>
                        )}
                        <Flex vertical gap={4}>
                            <Text className="text-[13px] font-medium">Applies from</Text>
                            <DatePicker
                                value={draft.from}
                                onChange={d => d && setDraft({ ...draft, from: d })}
                                disabledDate={d => d.isBefore(dayjs(view.today), 'day')}
                                format="ddd D MMM YYYY"
                                allowClear={false}
                                aria-label="Applies from"
                            />
                        </Flex>
                        <Flex gap={12} wrap="wrap">
                            <Flex vertical gap={4}>
                                <Text className="text-[13px] font-medium">Shift start</Text>
                                <TimePicker value={draft.start} onChange={t => t && setDraft({ ...draft, start: t })} format="h:mm A" use12Hours minuteStep={15} allowClear={false} aria-label="Shift start" />
                            </Flex>
                            <Flex vertical gap={4}>
                                <Text className="text-[13px] font-medium">Shift end</Text>
                                <TimePicker value={draft.end} onChange={t => t && setDraft({ ...draft, end: t })} format="h:mm A" use12Hours minuteStep={15} allowClear={false} aria-label="Shift end" />
                            </Flex>
                        </Flex>
                        {draftShift && (
                            <Text type="secondary" className="text-xs" data-shift-preview>
                                {draftShift.start === draftShift.end ? 'The shift can’t start and end at the same time.' : `Shift ${shiftText(draftShift)}.`}
                            </Text>
                        )}
                        <Flex vertical gap={4}>
                            <Text className="text-[13px] font-medium">Weekly off</Text>
                            <Checkbox.Group value={draft.weeklyOff} onChange={v => setDraft({ ...draft, weeklyOff: v as Weekday[] })} options={WEEKDAYS.map(d => ({ value: d, label: dayShort(d) }))} />
                        </Flex>
                        <Text type="secondary" className="text-xs">
                            Days before {fmt(draft.from.format('YYYY-MM-DD'))} keep the shift they had.
                        </Text>
                    </Flex>
                )}
            </Modal>
        </Card>
    );
};

export default WorkScheduleCard;
