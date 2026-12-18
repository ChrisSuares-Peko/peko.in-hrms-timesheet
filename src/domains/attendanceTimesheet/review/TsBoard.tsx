// PROTOTYPE-SETUP (Timesheet update, 18 Dec): My team → Team timesheets → Team timesheets (managers) and Payroll →
// Timesheet → All timesheets (Admin / HR, with a department filter and search), from the prototype's TsBoard.
// One week (defaults to last week). A row per person: name (opens their full timesheet), a cell per day — on target /
// ▲ 1h+ over / ▼ 1h+ short / leave / off (opens that day) — the week's total "of needed", the status with a note, and
// the action that fits: waiting for you → Review (+ Approve when clean); late → Remind; any other past week → Ask for
// update (a note; the status doesn't change). "Remind n not submitted" and "Approve n clean" above the table.
import { useCallback, useEffect, useMemo, useState } from 'react';

import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Button, Flex, Input, Select, Skeleton, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';

import StatusTag from '@src/components/peko/StatusTag';
import { addDays, formatDuration, weekStartOf } from '@src/prototype/rules/attendance';

import { AskUpdateModal, plural, useReviewScope, useToast } from './reviewShared';
import TsReviewSheet from './TsReviewSheet';
import { getAdminDepartments, getTsBoard, tsApproveMany, tsAskUpdate, tsRemind, type TsAudience } from '../api';
import { WeekStatusTag } from '../components/StatusTags';
import TimesheetReviewDrawer, { type ReviewTarget } from '../team/TimesheetReviewDrawer';
import type { TsBoard as TsBoardData, TsBoardRow, TsDayCell, TsReviewItem } from '../types';

const isoToday = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const CELL: Record<TsDayCell['kind'], string> = {
    ok: 'bg-[var(--peko-info-bg)] text-[var(--peko-info-ink)]',
    over: 'bg-[var(--peko-warning-bg)] text-[var(--peko-warning-ink)]',
    short: 'bg-[var(--peko-error-bg)] text-[var(--peko-error-ink)]',
    leave: 'bg-[var(--peko-leave-bg)] text-[var(--peko-leave-ink)]',
    off: 'bg-transparent text-[var(--peko-muted)]',
    future: 'bg-transparent border border-dashed border-[var(--peko-border)]',
    none: 'bg-[var(--peko-track)] text-[var(--peko-muted)]',
};

const dayHead = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });

const Legend = () => (
    <Flex gap={16} wrap="wrap" align="center" className="text-xs text-[var(--peko-muted)]">
        {(
            [
                ['ok', 'on target'],
                ['over', '▲ an hour or more over'],
                ['short', '▼ an hour or more short'],
                ['leave', 'leave'],
            ] as const
        ).map(([k, t]) => (
            <span key={k}>
                <i className={`mr-1 inline-block h-3 w-3 rounded align-[-2px] ${CELL[k]}`} /> {t}
            </span>
        ))}
        <span className="flex-1" />
        <span>Click a name or a day to open that timesheet.</span>
    </Flex>
);

const TsBoard = ({ audience, onChanged }: { audience: TsAudience; onChanged?: () => void }) => {
    const scope = useReviewScope(audience);
    const toast = useToast();
    const hr = audience === 'hr';
    const thisWeek = weekStartOf(isoToday());
    const lastWeek = addDays(thisWeek, -7);
    const [ws, setWs] = useState(lastWeek);
    const [dept, setDept] = useState('all');
    const [search, setSearch] = useState('');
    const [q, setQ] = useState('');
    const [departments, setDepartments] = useState<string[]>([]);
    const [board, setBoard] = useState<TsBoardData | null>(null);
    const [loading, setLoading] = useState(true);
    const [rev, setRev] = useState<TsReviewItem | null>(null);
    const [full, setFull] = useState<ReviewTarget | null>(null);
    const [ask, setAsk] = useState<TsBoardRow | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    useEffect(() => {
        if (hr) getAdminDepartments(scope).then(res => setDepartments(res || []));
    }, [hr, scope]);
    // Search as you type, a moment after the last key.
    useEffect(() => {
        const t = setTimeout(() => setQ(search.trim()), 250);
        return () => clearTimeout(t);
    }, [search]);

    const load = useCallback(async () => {
        setLoading(true);
        const res = await getTsBoard(scope, audience, { date: ws, department: dept === 'all' ? undefined : dept, q: q || undefined });
        setBoard(res || null);
        setLoading(false);
    }, [scope, audience, ws, dept, q]);
    useEffect(() => {
        load();
    }, [load]);
    const changed = async () => {
        await load();
        onChanged?.();
    };

    const rows = board?.rows ?? [];
    const late = rows.filter(r => r.late);
    const clean = rows.filter(r => r.item?.clean);

    const approve = async (items: TsReviewItem[], label: string) => {
        setBusy(label);
        const res = await tsApproveMany(
            scope,
            audience,
            items.map(i => ({ employeeId: i.employee.id, weekStart: i.weekStart }))
        );
        setBusy(null);
        if (res && res.approved) toast(items.length === 1 ? `Approved for ${items[0].employee.name}` : `${res.approved} approved`);
        await changed();
        return Boolean(res && res.approved);
    };
    const remind = async (list: TsBoardRow[], label: string) => {
        setBusy(label);
        const res = await tsRemind(
            scope,
            audience,
            list.map(r => ({ employeeId: r.employee.id, weekStart: r.late!.weekStart }))
        );
        setBusy(null);
        if (res && res.sent) toast(`Reminder sent to ${list.length === 1 ? list[0].employee.name : plural(res.sent, 'person', 'people')}`);
    };

    const columns: ColumnsType<TsBoardRow> = useMemo(
        () => [
            {
                title: hr ? 'Employee' : 'Team member',
                key: 'who',
                fixed: 'left',
                width: 190,
                render: (_, r) => (
                    <Flex vertical className="min-w-0">
                        <Button type="link" className="!h-auto !p-0 text-left font-medium" onClick={() => setFull({ employeeId: r.employee.id, date: ws })} data-open-person={r.employee.id}>
                            {r.employee.name}
                        </Button>
                        <span className="truncate text-xs text-[var(--peko-muted)]">{hr ? r.employee.department : r.employee.designation}</span>
                    </Flex>
                ),
            },
            ...(board?.days ?? []).map((d, i) => ({
                title: dayHead(d),
                key: d,
                width: 76,
                align: 'center' as const,
                render: (_: unknown, r: TsBoardRow) => {
                    const c = r.cells[i];
                    return (
                        <button
                            type="button"
                            className={`inline-flex min-h-[32px] w-full min-w-[62px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border-0 px-1 text-[13px] ${CELL[c.kind]}`}
                            aria-label={`${r.employee.name}, ${dayHead(d)}`}
                            onClick={() => setFull({ employeeId: r.employee.id, date: d })}
                            data-cell={c.kind}
                        >
                            {c.text || ' '}
                        </button>
                    );
                },
            })),
            {
                title: 'Week',
                key: 'week',
                align: 'right' as const,
                width: 96,
                render: (_, r) => (
                    <Flex vertical align="flex-end">
                        <b className="font-medium tabular-nums">{formatDuration(r.loggedMinutes)}</b>
                        <span className="text-xs text-[var(--peko-muted)]">of {formatDuration(r.neededMinutes)}</span>
                    </Flex>
                ),
            },
            ...(board?.approvalOn
                ? [
                      {
                          title: 'Status',
                          key: 'status',
                          width: 190,
                          render: (_: unknown, r: TsBoardRow) => {
                              let noteCls = 'text-[var(--peko-muted)]';
                              if (r.item) noteCls = r.item.clean ? 'text-[var(--peko-success-ink)]' : 'text-[var(--peko-warning-ink)]';
                              else if (r.late) noteCls = 'text-[var(--peko-error-ink)]';
                              return (
                                  <Flex vertical gap={3} align="flex-start">
                                      {r.item ? <StatusTag tone="error">Waiting for you</StatusTag> : <WeekStatusTag status={r.status} />}
                                      {r.note && <span className={`text-xs ${noteCls}`}>{r.note}</span>}
                                  </Flex>
                              );
                          },
                      },
                  ]
                : []),
            {
                title: 'Action',
                key: 'action',
                align: 'right' as const,
                width: 170,
                render: (_, r) => (
                    <Flex gap={6} justify="flex-end" wrap="nowrap">
                        {r.action === 'review' && r.item && (
                            <>
                                <Button size="small" onClick={() => setRev(r.item)}>
                                    Review
                                </Button>
                                {r.item.clean && (
                                    <Button size="small" type="primary" loading={busy === `a-${r.employee.id}`} onClick={() => approve([r.item!], `a-${r.employee.id}`)}>
                                        Approve
                                    </Button>
                                )}
                            </>
                        )}
                        {r.action === 'remind' && (
                            <Button size="small" loading={busy === `r-${r.employee.id}`} onClick={() => remind([r], `r-${r.employee.id}`)}>
                                Remind
                            </Button>
                        )}
                        {r.action === 'ask' && (
                            <Button size="small" type="text" onClick={() => setAsk(r)}>
                                Ask for update
                            </Button>
                        )}
                    </Flex>
                ),
            },
        ],
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [board, hr, ws, busy]
    );

    return (
        <Flex vertical gap={12} data-ts-board={audience}>
            <Flex gap={8} align="center" wrap="wrap">
                <Button icon={<LeftOutlined />} aria-label="Previous week" onClick={() => setWs(w => addDays(w, -7))} />
                <Typography.Text strong className="min-w-[150px] text-center text-base" data-board-week>
                    {board?.label ?? ' '}
                </Typography.Text>
                <Button icon={<RightOutlined />} aria-label="Next week" disabled={ws >= thisWeek} onClick={() => setWs(w => addDays(w, 7))} />
                {ws !== lastWeek && (
                    <Button type="text" onClick={() => setWs(lastWeek)}>
                        Last week
                    </Button>
                )}
                {hr && (
                    <>
                        <Select
                            value={dept}
                            onChange={setDept}
                            aria-label="Department"
                            className="min-w-[170px]"
                            options={[{ value: 'all', label: 'All departments' }, ...departments.map(d => ({ value: d, label: d }))]}
                        />
                        <Input.Search allowClear placeholder="Search employees" aria-label="Search employees" className="!w-[210px]" value={search} onChange={e => setSearch(e.target.value)} />
                    </>
                )}
                <span className="flex-1" />
                {late.length > 0 && (
                    <Button size="small" loading={busy === 'remind-n'} onClick={() => remind(late, 'remind-n')} data-remind-n>
                        Remind {late.length} not submitted
                    </Button>
                )}
                {clean.length > 0 && (
                    <Button
                        size="small"
                        type="primary"
                        loading={busy === 'approve-n'}
                        onClick={() =>
                            approve(
                                clean.map(r => r.item!),
                                'approve-n'
                            )
                        }
                        data-approve-clean
                    >
                        Approve {clean.length} clean
                    </Button>
                )}
            </Flex>
            {!board && loading ? (
                <Skeleton active paragraph={{ rows: 6 }} />
            ) : (
                <div className="min-w-0 overflow-hidden rounded-[var(--peko-radius-card,8px)] border border-solid border-[var(--peko-border)] bg-white">
                    <Table<TsBoardRow>
                        rowKey={r => r.employee.id}
                        columns={columns}
                        dataSource={rows}
                        loading={loading}
                        pagination={false}
                        size="middle"
                        scroll={{ x: 'max-content' }}
                        locale={{ emptyText: hr ? 'No one to show. Change the department or search.' : 'No one reports to you yet.' }}
                    />
                </div>
            )}
            <Legend />
            <TsReviewSheet
                item={rev}
                hasNext={false}
                onClose={() => setRev(null)}
                onApprove={async item => {
                    const ok = await approve([item], 'sheet');
                    if (ok) setRev(null);
                    return ok;
                }}
                onAsk={item => {
                    const row = rows.find(r => r.employee.id === item.employee.id);
                    if (row) setAsk(row);
                }}
                onFull={item => {
                    setRev(null);
                    setFull({ employeeId: item.employee.id, date: item.weekStart });
                }}
            />
            <TimesheetReviewDrawer target={full} reviewer={hr ? 'PAYROLL' : 'MANAGER'} onClose={() => setFull(null)} onDecided={() => changed()} />
            <AskUpdateModal
                target={ask ? { name: ask.employee.name, label: `the week of ${board?.label ?? ''}`, waiting: Boolean(ask.item) } : null}
                onCancel={() => setAsk(null)}
                onSend={async note => {
                    if (!ask) return false;
                    const res = await tsAskUpdate(scope, audience, ask.employee.id, ask.item?.weekStart ?? ws, note);
                    if (!res) return false;
                    toast(res.sentBack ? `Sent back to ${ask.employee.name}` : `Update requested from ${ask.employee.name}`);
                    setAsk(null);
                    setRev(null);
                    await changed();
                    return true;
                }}
            />
        </Flex>
    );
};

export default TsBoard;
