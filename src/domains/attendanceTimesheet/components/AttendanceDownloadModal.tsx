// PROTOTYPE-SETUP (Attendance module): the attendance download popup — the same for the employee ("Download my
// attendance"), the manager (Team attendance: whole team / one employee / choose employees) and HR (Payroll →
// Attendance: everyone, by department). Daily records or Monthly summary; This month / Last month / Custom range.
// Excel; if the Excel file can't be made, a CSV instead.
import { useEffect, useState } from 'react';

import { Button, Checkbox, DatePicker, Flex, Input, Modal, Radio, Select, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';

import { downloadSheet } from '@src/domains/dashboard/globalBusinessSetup/utils/excel/downloadSheet';
import { useAppDispatch } from '@src/hooks/store';
import { showToast } from '@src/slices/apiSlice';

import type { AttendanceExport, AttendanceExportKind, PersonRef } from '../types';

const { Text } = Typography;

type Range = 'this' | 'last' | 'custom';
type Who = 'all' | 'one' | 'some';

const rangeOf = (r: Range, custom: [Dayjs, Dayjs] | null): [string, string] => {
    const fmt = (d: Dayjs) => d.format('YYYY-MM-DD');
    if (r === 'last') {
        const m = dayjs().subtract(1, 'month');
        return [fmt(m.startOf('month')), fmt(m.endOf('month'))];
    }
    if (r === 'custom' && custom) return [fmt(custom[0]), fmt(custom[1])];
    return [fmt(dayjs().startOf('month')), fmt(dayjs())];
};

const csvOf = (rows: (string | number)[][]) => rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');

const saveCsv = (rows: (string | number)[][], fileName: string) => {
    const url = URL.createObjectURL(new Blob([csvOf(rows)], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
    }, 0);
};

const AttendanceDownloadModal = ({
    open,
    title,
    people,
    fileStem,
    onClose,
    fetchExport,
}: {
    open: boolean;
    title: string;
    /** People to choose from (My team / Payroll); none = the employee themself. */
    people?: PersonRef[];
    fileStem: string;
    onClose: () => void;
    fetchExport: (p: { kind: AttendanceExportKind; from: string; to: string; employees?: number[] }) => Promise<AttendanceExport | false | undefined | null>;
}) => {
    const dispatch = useAppDispatch();
    const [kind, setKind] = useState<AttendanceExportKind>('daily');
    const [range, setRange] = useState<Range>('this');
    const [custom, setCustom] = useState<[Dayjs, Dayjs] | null>(null);
    const [who, setWho] = useState<Who>('all');
    const [one, setOne] = useState<number | null>(null);
    const [some, setSome] = useState<number[]>([]);
    const [search, setSearch] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!open) return;
        setKind('daily');
        setRange('this');
        setCustom(null);
        setWho('all');
        setOne(people?.[0]?.id ?? null);
        setSome([]);
        setSearch('');
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

    const chosen = (() => {
        if (!people) return undefined;
        if (who === 'one') return one ? [one] : [];
        if (who === 'some') return some;
        return people.map(p => p.id);
    })();
    const blocked = (range === 'custom' && !custom) || (chosen !== undefined && !chosen.length);

    const download = async () => {
        const [from, to] = rangeOf(range, custom);
        setBusy(true);
        const res = await fetchExport({ kind, from, to, ...(chosen ? { employees: chosen } : {}) });
        setBusy(false);
        if (!res) return;
        const rows = [res.columns, ...res.rows];
        const name = `${fileStem}-${kind === 'daily' ? 'daily' : 'summary'}-${from}-to-${to}`;
        try {
            await downloadSheet(rows, kind === 'daily' ? 'Daily records' : 'Monthly summary', `${name}.xlsx`);
        } catch {
            saveCsv(rows, `${name}.csv`);
        }
        dispatch(showToast({ variant: 'success', description: `Downloaded ${res.rows.length} ${res.rows.length === 1 ? 'row' : 'rows'}.` }));
        onClose();
    };

    const shown = (people ?? []).filter(p => !search.trim() || `${p.name} ${p.employeeId}`.toLowerCase().includes(search.trim().toLowerCase()));

    return (
        <Modal
            open={open}
            title={title}
            onCancel={onClose}
            destroyOnHidden
            footer={
                <Flex justify="end" gap={8}>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="primary" onClick={download} loading={busy} disabled={blocked} data-download>
                        Download
                    </Button>
                </Flex>
            }
            data-attendance-download
        >
            <Flex vertical gap={14}>
                <Flex vertical gap={6}>
                    <Text className="text-[13px] font-medium">What</Text>
                    <Radio.Group
                        optionType="button"
                        value={kind}
                        onChange={e => setKind(e.target.value)}
                        options={[
                            { value: 'daily', label: 'Daily records' },
                            { value: 'summary', label: 'Monthly summary' },
                        ]}
                        aria-label="What to download"
                    />
                </Flex>
                <Flex vertical gap={6}>
                    <Text className="text-[13px] font-medium">Dates</Text>
                    <Radio.Group
                        optionType="button"
                        value={range}
                        onChange={e => setRange(e.target.value)}
                        options={[
                            { value: 'this', label: 'This month' },
                            { value: 'last', label: 'Last month' },
                            { value: 'custom', label: 'Custom range' },
                        ]}
                        aria-label="Dates"
                    />
                    {range === 'custom' && (
                        <DatePicker.RangePicker
                            value={custom}
                            onChange={v => setCustom(v && v[0] && v[1] ? [v[0], v[1]] : null)}
                            disabledDate={d => d.isAfter(dayjs(), 'day')}
                            format="D MMM YYYY"
                            aria-label="Custom range"
                        />
                    )}
                </Flex>
                {people && (
                    <Flex vertical gap={6}>
                        <Text className="text-[13px] font-medium">Employees</Text>
                        <Radio.Group
                            optionType="button"
                            value={who}
                            onChange={e => setWho(e.target.value)}
                            options={[
                                { value: 'all', label: `Everyone (${people.length})` },
                                { value: 'one', label: 'One employee' },
                                { value: 'some', label: 'Choose employees' },
                            ]}
                            aria-label="Employees"
                        />
                        {who === 'one' && (
                            <Select showSearch optionFilterProp="label" value={one ?? undefined} onChange={setOne} options={people.map(p => ({ value: p.id, label: `${p.name} · ${p.employeeId}` }))} aria-label="Employee" />
                        )}
                        {who === 'some' && (
                            <Flex vertical gap={6}>
                                <Flex gap={8} align="center">
                                    <Input.Search value={search} onChange={e => setSearch(e.target.value)} placeholder="Search" allowClear aria-label="Search employees" />
                                    <Checkbox
                                        checked={some.length === people.length && people.length > 0}
                                        indeterminate={some.length > 0 && some.length < people.length}
                                        onChange={e => setSome(e.target.checked ? people.map(p => p.id) : [])}
                                    >
                                        Select all
                                    </Checkbox>
                                </Flex>
                                <div className="max-h-[220px] overflow-y-auto rounded-[var(--peko-radius-inner)] border border-solid border-[var(--peko-border)] p-2">
                                    <Checkbox.Group value={some} onChange={v => setSome(v as number[])} className="flex flex-col gap-1">
                                        {shown.map(p => (
                                            <Checkbox key={p.id} value={p.id}>
                                                {p.name} <Text type="secondary">· {p.employeeId}</Text>
                                            </Checkbox>
                                        ))}
                                    </Checkbox.Group>
                                </div>
                                <Text type="secondary" className="text-xs">
                                    {some.length} selected
                                </Text>
                            </Flex>
                        )}
                    </Flex>
                )}
                <Text type="secondary" className="text-xs">
                    {kind === 'daily'
                        ? 'One row per person per day: shift, check-in (edited by the employee or not), check-out, breaks, hours, location and status.'
                        : 'One row per person: working days, present, late, left early, missing check-outs, automatic check-outs, half days, absences, leave, holidays, leave deducted, loss of pay and payable days.'}
                </Text>
            </Flex>
        </Modal>
    );
};

export default AttendanceDownloadModal;
