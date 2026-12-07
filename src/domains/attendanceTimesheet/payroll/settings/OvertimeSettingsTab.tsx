// PROTOTYPE-SETUP (Attendance module): Payroll settings → Overtime. Overtime on / off (off: no suggestions, no ESS
// Overtime tab, no new requests; approved overtime still counts and pending requests stay approvable) · Overtime
// rules (suggest from N min extra) · Approvals (+ extra approval for longer overtime, email copies) · change log.
import { Card, Flex, InputNumber, Typography } from 'antd';

import { useDevPage } from '@src/prototype/devNotes/devPage';

import { type ApprovalDraft, ApprovalSetup, CardTitle, SettingsHeader, SettingsLoading, SettingsLogCard, SwitchCard, approvalBody, approvalDraftOf, useSettingsDraft } from './settingsUi';
import type { AtsSettings } from '../../types';

const { Text } = Typography;

interface Draft {
    overtimeOn: boolean;
    overtimeMinimumMinutes: number;
    approval: ApprovalDraft;
}

const pick = (s: AtsSettings): Draft => ({ overtimeOn: s.overtimeOn, overtimeMinimumMinutes: s.overtimeMinimumMinutes, approval: approvalDraftOf(s, 'overtime') });
const toBody = (d: Draft) => ({ overtimeOn: d.overtimeOn, overtimeMinimumMinutes: d.overtimeMinimumMinutes, ...approvalBody('overtime', d.approval) });

const OvertimeSettingsTab = () => {
    useDevPage('pay:settings:ot');
    const { settings, draft, set, save, discard, dirty, saving, loading, logKey } = useSettingsDraft(pick, toBody, 'Overtime settings saved.');
    if (!settings || !draft) return <SettingsLoading loading={loading} />;
    return (
        <Flex vertical gap={16} className="w-full min-w-0" data-overtime-settings>
            <SettingsHeader title="Overtime" tip="Whether employees can claim overtime, when it’s suggested, and who approves it." updatedAt={settings.updatedAt} dirty={dirty} saving={saving} onSave={save} onDiscard={discard} />
            <SwitchCard
                title="Overtime"
                tip="When on, the system suggests overtime when someone works past their shift, and employees can request it or plan it ahead. It only counts once every approval is given."
                on={draft.overtimeOn}
                line={draft.overtimeOn ? 'The system suggests overtime, employees request it, and it counts once approved.' : 'No overtime suggestions or requests. Requests already approved still count.'}
                onChange={on => set({ overtimeOn: on })}
            />
            {draft.overtimeOn && (
                <>
                    <Card
                        size="small"
                        title={
                            <CardTitle
                                title="Overtime rules"
                                tip="Overtime is hours worked beyond the shift length, whatever time someone checks in. Every hour worked on a weekly off or public holiday counts as overtime. Paid leave or holiday hours that weren’t worked never count. Overtime is only created when the employee requests it, and only counts once approved."
                            />
                        }
                        data-overtime-rules
                    >
                        <Flex align="center" gap={8}>
                            <Text className="text-sm">Suggest overtime from</Text>
                            <InputNumber min={0} max={600} step={5} value={draft.overtimeMinimumMinutes} onChange={n => set({ overtimeMinimumMinutes: Number(n ?? 0) })} className="!w-[90px]" aria-label="Suggest overtime from" />
                            <Text type="secondary" className="text-xs">min extra</Text>
                        </Flex>
                    </Card>
                    <ApprovalSetup type="overtime" value={draft.approval} onChange={approval => set({ approval })} />
                </>
            )}
            <SettingsLogCard tab="ot" refreshKey={logKey} />
        </Flex>
    );
};

export default OvertimeSettingsTab;
