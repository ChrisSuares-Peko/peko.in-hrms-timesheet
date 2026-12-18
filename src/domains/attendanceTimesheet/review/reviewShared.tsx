// PROTOTYPE-SETUP (Timesheet update, 18 Dec): what the review screens share — who is asking (a manager in ESS, or
// Admin / HR in Payroll), the card they sit in, a flag line, and the "Ask for update" dialog.
// Used by My team → Team timesheets (To approve, Team timesheets, Reports) and Payroll → Timesheet (To sort out, All
// timesheets, Reports). Same components, different people and queue: the server decides both.
import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';

import { Input, Modal, Typography } from 'antd';

import { useAppDispatch } from '@src/hooks/store';
import { showToast } from '@src/slices/apiSlice';

import type { AtsScope, TsAudience } from '../api';
import { useAtsScope } from '../hooks/useAtsScope';
import { usePayrollScope } from '../payroll/usePayrollAts';
import type { TsReviewFlag, TsReviewTone } from '../types';

/** The scope the calls go out as: the ESS persona (manager) or the corporate user (Admin / HR). */
export const useReviewScope = (audience: TsAudience): AtsScope => {
    const ess = useAtsScope();
    const payroll = usePayrollScope();
    return audience === 'manager' ? ess : payroll;
};

export const useToast = () => {
    const dispatch = useAppDispatch();
    return useCallback((description: string) => dispatch(showToast({ variant: 'success', description })), [dispatch]);
};

const TONE_BG: Record<TsReviewTone, string> = {
    red: 'var(--peko-error-bg)',
    amber: 'var(--peko-warning-bg)',
    blue: 'var(--peko-info-bg)',
};

/** One reason worth a look, on its tone's soft fill. */
export const FlagLine = ({ flag }: { flag: Pick<TsReviewFlag, 'text' | 'tone'> }) => (
    <div className="rounded-[var(--peko-radius-notice,14px)] px-3 py-2 text-[13px] text-[var(--peko-text)]" style={{ background: TONE_BG[flag.tone] }} data-flag={flag.tone}>
        {flag.text}
    </div>
);

/** A card with a round icon, a title, a line under it and something on the right. */
export const ReviewCard = ({ icon, tone = 'neutral', title, sub, right, children, ...rest }: {
    icon: ReactNode;
    tone?: 'good' | 'warn' | 'neutral';
    title: string;
    sub?: string;
    right?: ReactNode;
    children: ReactNode;
    [data: `data-${string}`]: string | undefined;
}) => {
    const iconCls = { good: 'bg-[var(--peko-success-bg)] text-[var(--peko-success-ink)]', warn: 'bg-[var(--peko-warning-bg)] text-[var(--peko-warning-ink)]', neutral: 'bg-[var(--peko-track)] text-[var(--peko-text-2)]' }[tone];
    return (
        <section className="peko-review-card min-w-0 overflow-hidden rounded-[var(--peko-radius-card,8px)] border border-solid border-[var(--peko-border)] bg-white" {...rest}>
            <div className="flex items-center gap-3 border-0 border-b border-solid border-[var(--peko-border)] px-4 py-3.5">
                <span className={`flex h-[34px] w-[34px] flex-none items-center justify-center rounded-xl text-[15px] font-semibold ${iconCls}`}>{icon}</span>
                <div className="min-w-0 flex-1">
                    <h2 className="m-0 text-base font-semibold text-[var(--peko-title)]">{title}</h2>
                    {sub && <div className="text-[13px] text-[var(--peko-muted)]">{sub}</div>}
                </div>
                {right}
            </div>
            {children}
        </section>
    );
};

export const EmptyLine = ({ children }: { children: ReactNode }) => <div className="px-4 py-4 text-sm text-[var(--peko-muted)]">{children}</div>;

/**
 * "Ask for update". On a week waiting for the reviewer it sends it back ("Send back"); on any other week it's a note to
 * the employee kept in the week's history ("Send request"). A note is required.
 */
export const AskUpdateModal = ({
    target,
    onCancel,
    onSend,
}: {
    target: { name: string; label: string; waiting: boolean } | null;
    onCancel: () => void;
    onSend: (note: string) => Promise<boolean>;
}) => {
    const [note, setNote] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const first = target?.name.split(' ')[0] ?? 'them';
    const close = () => {
        setNote('');
        setError(null);
        onCancel();
    };
    const send = async () => {
        if (!note.trim()) {
            setError('Add a short note so they know what to change.');
            return;
        }
        setBusy(true);
        const ok = await onSend(note.trim());
        setBusy(false);
        if (ok) {
            setNote('');
            setError(null);
        }
    };
    return (
        <Modal
            open={Boolean(target)}
            title="Ask for update"
            okText={target?.waiting ? 'Send back' : 'Send request'}
            okButtonProps={{ loading: busy, danger: target?.waiting }}
            onOk={send}
            onCancel={close}
            destroyOnHidden
        >
            <label htmlFor="ts-ask-note" className="mb-1 block text-sm text-[var(--peko-text)]">
                {target?.waiting ? `What should ${first} fix?` : `What should ${first} change in ${target?.label ?? 'this week'}?`}
            </label>
            <Input.TextArea
                id="ts-ask-note"
                rows={3}
                maxLength={500}
                autoFocus
                value={note}
                status={error ? 'error' : undefined}
                onChange={e => {
                    setNote(e.target.value);
                    if (e.target.value.trim()) setError(null);
                }}
            />
            {error ? (
                <Typography.Text type="danger" className="mt-1 block text-sm">
                    {error}
                </Typography.Text>
            ) : (
                <Typography.Text type="secondary" className="mt-1 block text-xs">
                    {target?.waiting ? 'It goes back to them with your note.' : 'They get your note; the timesheet’s status doesn’t change. It’s kept in the week’s history.'}
                </Typography.Text>
            )}
        </Modal>
    );
};

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
