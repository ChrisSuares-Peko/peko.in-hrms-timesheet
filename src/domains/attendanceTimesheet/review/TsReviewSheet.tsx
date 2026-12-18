// PROTOTYPE-SETUP (Timesheet update, 18 Dec): the review side panel for one waiting period (from the prototype's
// TsReviewDrawer). Tiles: Logged (of needed) · Difference · Project codes. A bar per day with a dashed line for the
// hours needed (red = 1h+ short, amber = 1h+ over, purple = leave). "Worth a look" (or "Nothing to check").
// Footer: Full timesheet (See changes for a change) · Ask for update · Approve and next (Approve on the last one). A
// change touching a processed payroll month can't be approved.
import { useState } from 'react';

import { LockOutlined } from '@ant-design/icons';
import { Alert, Button, Drawer, Flex, Grid, Typography } from 'antd';

import { formatDuration } from '@src/prototype/rules/attendance';
import { differenceText } from '@src/prototype/rules/timesheetReview';

import { FlagLine } from './reviewShared';
import type { TsDayCell, TsReviewItem } from '../types';

const BAR: Record<TsDayCell['kind'], string> = {
    short: 'var(--peko-error)',
    over: 'var(--peko-warning)',
    leave: '#A78BFA',
    ok: 'var(--peko-info-ink)',
    off: 'var(--peko-info-ink)',
    future: 'var(--peko-info-ink)',
    none: 'var(--peko-info-ink)',
};

const dayShort = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' });

const Tile = ({ label, value, sub, color }: { label: string; value: string | number; sub: string; color?: string }) => (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl border border-solid border-[var(--peko-border)] px-3 py-2.5">
        <span className="text-xs text-[var(--peko-muted)]">{label}</span>
        <b className="text-[19px] font-semibold tabular-nums" style={color ? { color } : undefined}>
            {value}
        </b>
        <span className="truncate text-xs text-[var(--peko-muted)]">{sub}</span>
    </div>
);

export interface TsReviewSheetProps {
    item: TsReviewItem | null;
    mode?: 'both' | string;
    /** Another one waits after this: the button reads "Approve and next". */
    hasNext: boolean;
    onClose: () => void;
    onApprove: (item: TsReviewItem) => Promise<boolean>;
    onAsk: (item: TsReviewItem) => void;
    onFull: (item: TsReviewItem) => void;
}

const TsReviewSheet = ({ item, mode, hasNext, onClose, onApprove, onAsk, onFull }: TsReviewSheetProps) => {
    const screens = Grid.useBreakpoint();
    const [busy, setBusy] = useState(false);
    const max = item ? Math.max(60, ...item.cells.map(c => Math.max(c.logged, c.target))) : 60;
    const diffColor = (() => {
        if (!item) return undefined;
        if (item.loggedMinutes < item.neededMinutes) return 'var(--peko-error-ink)';
        return item.loggedMinutes - item.neededMinutes >= 60 ? 'var(--peko-warning-ink)' : undefined;
    })();
    const approve = async () => {
        if (!item) return;
        setBusy(true);
        await onApprove(item);
        setBusy(false);
    };
    return (
        <Drawer
            open={Boolean(item)}
            onClose={onClose}
            width={screens.md ? 580 : '100%'}
            placement={screens.md ? 'right' : 'bottom'}
            height={screens.md ? undefined : '92%'}
            rootClassName="peko-side-sheet"
            destroyOnHidden
            title={
                item && (
                    <div className="min-w-0">
                        <div className="text-xs font-normal text-[var(--peko-muted)]">
                            {item.change ? 'Change to review' : 'Timesheet to review'}
                            {item.final ? ' · final approval' : ''}
                        </div>
                        <div className="truncate text-[17px] font-semibold">
                            {item.employee.name} · {item.label}
                        </div>
                    </div>
                )
            }
            footer={
                item && (
                    <Flex gap={8} align="center" wrap="wrap">
                        <Button onClick={() => onFull(item)} data-sheet-full>
                            {item.edited ? 'See changes' : 'Full timesheet'}
                        </Button>
                        <span className="flex-1" />
                        <Button onClick={() => onAsk(item)} data-sheet-ask>
                            Ask for update
                        </Button>
                        <Button type="primary" loading={busy} disabled={Boolean(item.cannotApprove)} onClick={approve} data-sheet-approve>
                            {hasNext ? 'Approve and next' : 'Approve'}
                        </Button>
                    </Flex>
                )
            }
        >
            {item && (
                <Flex vertical gap={4} data-review-sheet={`${item.employee.id}|${item.weekStart}`}>
                    <div className="grid grid-cols-3 gap-2.5">
                        <Tile label="Logged" value={formatDuration(item.loggedMinutes)} sub={`of ${formatDuration(item.neededMinutes)} needed`} />
                        <Tile label="Difference" value={differenceText(item.loggedMinutes, item.neededMinutes)} sub={item.loggedMinutes >= item.neededMinutes ? 'over' : 'short'} color={diffColor} />
                        <Tile label="Project codes" value={item.codes.length} sub={item.codes.slice(0, 3).join(' · ') || 'none'} />
                    </div>
                    <h3 className="mb-2 mt-4 text-[13px] font-semibold">Each day</h3>
                    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(item.cells.length, 7)}, minmax(0, 1fr))` }}>
                        {item.cells.map(c => {
                            let top = c.kind === 'future' ? '' : formatDuration(c.logged);
                            if (c.kind === 'leave') top = 'Leave';
                            if (c.kind === 'off') top = 'Off';
                            return (
                                <Flex key={c.date} vertical align="center" gap={4} data-bar={c.kind}>
                                    <span className="min-h-4 text-xs font-medium">{top}</span>
                                    <div className="relative flex h-[110px] w-full items-end overflow-hidden rounded-md bg-[var(--peko-subtle)]">
                                        <div className="w-full rounded-t-md" style={{ height: `${(c.logged / max) * 100}%`, background: BAR[c.kind] }} />
                                        {c.target > 0 && <i className="absolute left-0 right-0 border-0 border-t-2 border-dashed border-[var(--peko-text-2)] opacity-55" style={{ bottom: `${(c.target / max) * 100}%` }} />}
                                    </div>
                                    <span className="text-xs text-[var(--peko-muted)]">{dayShort(c.date)}</span>
                                </Flex>
                            );
                        })}
                    </div>
                    <Typography.Text type="secondary" className="text-xs">
                        The line is the hours needed that day.
                    </Typography.Text>
                    <h3 className="mb-2 mt-4 text-[13px] font-semibold">{item.flags.length ? 'Worth a look' : 'Nothing to check'}</h3>
                    <Flex vertical gap={6}>
                        {item.flags.length ? (
                            item.flags.map((f, i) => <FlagLine key={`${f.kind}-${f.date ?? i}`} flag={f} />)
                        ) : (
                            <div className="rounded-[14px] bg-[var(--peko-success-bg)] px-3 py-2 text-[13px]">
                                Hours match what’s needed each day{mode === 'both' ? ' and sit inside check-in / check-out' : ''}.
                            </div>
                        )}
                    </Flex>
                    {item.edited && (
                        <Typography.Text type="secondary" className="mt-2 text-xs">
                            Open See changes to compare it with the earlier version.
                        </Typography.Text>
                    )}
                    {item.cannotApprove && <Alert className="mt-2.5" type="info" showIcon icon={<LockOutlined />} message={item.cannotApprove} data-cannot-approve />}
                </Flex>
            )}
        </Drawer>
    );
};

export default TsReviewSheet;
