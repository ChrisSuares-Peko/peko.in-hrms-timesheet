// PROTOTYPE-SETUP (Timesheet update): Submit day / week / month — the popup for the selected day's period, shared by
// the workspace and the Overview timesheet card. What it shows comes from submitPopupOf (tested); a short period lists
// what's missing ("Log the missing time to submit") with Review entries only, as do entries missing details.
import { RightOutlined, WarningFilled } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import dayjs from 'dayjs';

import { shortText } from '@src/prototype/rules/timesheetEngine';

import type { TimesheetWeekView } from '../types';
import { submitPopupOf } from './submitPopup';

const dayText = (iso: string) => dayjs(iso).format('ddd, D MMM');

const Row = ({ label, text, onClick }: { label: string; text: string; onClick: () => void }) => (
    <button
        type="button"
        onClick={onClick}
        className="flex w-full cursor-pointer items-center gap-3 rounded-md border border-solid border-[var(--peko-border)] bg-white px-3 py-2 text-left text-[13px] hover:bg-[var(--peko-bg-subtle,#f7f7f8)]"
        data-short-row
    >
        <span className="w-[96px] shrink-0 font-medium text-[var(--peko-text)]">{label}</span>
        <span className="min-w-0 flex-1 text-[var(--peko-muted)]">{text}</span>
        <RightOutlined className="text-[10px] text-[var(--peko-muted)]" aria-hidden />
    </button>
);

export interface SubmitPeriodModalProps {
    view: TimesheetWeekView | null;
    busy?: boolean;
    onConfirm: (view: TimesheetWeekView) => void;
    /** Open a day (and close). */
    onReview: (date: string) => void;
    onClose: () => void;
}

const SubmitPeriodModal = ({ view, busy, onConfirm, onReview, onClose }: SubmitPeriodModalProps) => {
    if (!view) return null;
    const p = submitPopupOf(view);
    const ok = (
        <Button key="ok" onClick={onClose}>
            OK
        </Button>
    );
    if (p.kind === 'nothing' || p.kind === 'sent')
        return (
            <Modal open title={p.title} onCancel={onClose} footer={[ok]} width={440} data-submit-period={p.kind}>
                <p className="m-0 text-sm">{p.kind === 'nothing' ? p.nothingText : p.sentText}</p>
            </Modal>
        );
    if (p.kind === 'short' || p.kind === 'issues') {
        const first = p.kind === 'short' ? view.short[0] : null;
        let firstDate = p.issues[0]?.date ?? view.days[0].date;
        if (first) firstDate = first.kind === 'day' ? first.date : first.days[0]?.date ?? first.weekStart;
        return (
            <Modal
                open
                title={
                    <span className="inline-flex items-center gap-2">
                        <WarningFilled className="text-[var(--peko-warning,#d97706)]" aria-hidden />
                        {p.kind === 'short' ? 'Log the missing time to submit' : 'Some entries need more details'}
                    </span>
                }
                onCancel={onClose}
                width={520}
                footer={[
                    <Button key="r" type="primary" onClick={() => onReview(firstDate)}>
                        Review entries
                    </Button>,
                ]}
                data-submit-period={p.kind}
            >
                <p className="mb-3 mt-0 text-[13px] text-[var(--peko-muted)]">
                    {p.kind === 'short'
                        ? `A ${p.word} can’t be submitted until its hours are logged. Time over is fine: it goes towards overtime.`
                        : 'Add what’s missing before you submit.'}
                </p>
                <div className="flex flex-col gap-1.5">
                    {p.kind === 'short'
                        ? view.short.map(x =>
                              x.kind === 'week' ? (
                                  <Row
                                      key={`w${x.weekStart}`}
                                      label={`Week of ${dayjs(x.weekStart).format('D MMM')}`}
                                      text={shortText(x)}
                                      onClick={() => onReview(x.days[0]?.date ?? x.weekStart)}
                                  />
                              ) : (
                                  <Row
                                      key={`${x.date}${x.min ? 'm' : ''}`}
                                      label={dayText(x.date)}
                                      text={[shortText(x), ...x.gaps.map(g => `Not logged ${g.text}`)].join(' · ')}
                                      onClick={() => onReview(x.date)}
                                  />
                              )
                          )
                        : p.issues.map(x => <Row key={`${x.entryId}${x.message}`} label={dayText(x.date)} text={x.message} onClick={() => onReview(x.date)} />)}
                </div>
            </Modal>
        );
    }
    return (
        <Modal
            open
            title={p.title}
            onCancel={onClose}
            width={440}
            footer={[
                <Button key="c" onClick={onClose}>
                    Cancel
                </Button>,
                <Button key="s" type="primary" loading={busy} onClick={() => onConfirm(view)} data-submit-confirm>
                    {p.button}
                </Button>,
            ]}
            data-submit-period="confirm"
        >
            <p className="m-0 text-sm">{p.summary}</p>
            <p className="mb-0 mt-2 text-[13px] text-[var(--peko-muted)]">{p.note}</p>
        </Modal>
    );
};

export default SubmitPeriodModal;
