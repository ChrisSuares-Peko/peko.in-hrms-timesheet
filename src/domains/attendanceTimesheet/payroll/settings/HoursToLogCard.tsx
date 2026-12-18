// PROTOTYPE-SETUP (Timesheet update): Payroll settings → Timesheet → Hours to log, laid out as numbered steps (the
// prototype's HoursToLogPanel). Step 2 follows step 1: every day → where each day's hours come from; across the week →
// the weekly total (hours a day × working days, or a fixed total) and step 3, a minimum each day. Then the lunch break
// and the blue "In short:" line (hoursRuleLine). Dated: the tab shows the "applies from Monday" banner.
import type { ReactNode } from 'react';

import { Card, Flex, InputNumber, Radio, Switch, Typography } from 'antd';

import { hoursRuleLine } from '@src/prototype/rules/timesheetEngine';

import { CardTitle } from './settingsUi';
import type { TsRules } from '../../types';

const { Text } = Typography;

const Step = ({ n, label, children, help }: { n: number; label: string; children: ReactNode; help?: ReactNode }) => (
    <Flex vertical gap={6} className="min-w-0 border-b border-[var(--peko-border)] pb-3 last:border-b-0" data-hours-step={n}>
        <Text className="text-[13px] font-medium">
            {n}. {label}
        </Text>
        {children}
        {help && (
            <Text type="secondary" className="text-xs">
                {help}
            </Text>
        )}
    </Flex>
);

/** An hours box ("9 hours a day"); the value is kept in minutes. */
const Hours = ({ value, onChange, unit, label, max = 24 }: { value: number; onChange: (mins: number) => void; unit: string; label: string; max?: number }) => (
    <Flex align="center" gap={8} wrap="wrap">
        <InputNumber
            min={0.5}
            max={max}
            step={0.5}
            value={value / 60}
            onChange={n => onChange(Math.round(Number(n ?? 0) * 60))}
            className="!w-[90px]"
            aria-label={label}
        />
        <Text type="secondary" className="text-xs">
            {unit}
        </Text>
    </Flex>
);

const Info = ({ children }: { children: ReactNode }) => (
    <Text type="secondary" className="text-xs">
        {children}
    </Text>
);

const HoursToLogCard = ({
    rules: r,
    attendanceOn,
    breaksRecorded,
    shiftText,
    onChange,
}: {
    rules: TsRules;
    attendanceOn: boolean;
    /** Breaks on with attendance: Start / End break adds the Break rows. */
    breaksRecorded: boolean;
    /** "9h for 9:00 AM – 6:00 PM" (the company shift). */
    shiftText: string;
    onChange: (patch: Partial<TsRules>) => void;
}) => {
    const day = r.tsRule === 'day';
    const total = r.tsWeekMode === 'total';
    const daily = attendanceOn ? (
        <Info>With attendance on, a day’s hours are the time from check-in to check-out.</Info>
    ) : (
        <Flex vertical gap={8}>
            <Radio.Group
                optionType="button"
                buttonStyle="solid"
                value={r.tsHrsFrom}
                onChange={e => onChange({ tsHrsFrom: e.target.value })}
                options={[
                    { value: 'shift', label: 'Each employee’s shift' },
                    { value: 'fixed', label: 'A fixed number' },
                ]}
                aria-label="Hours each day come from"
            />
            {r.tsHrsFrom === 'fixed' ? (
                <Hours value={r.tsFixedMin} onChange={tsFixedMin => onChange({ tsFixedMin })} unit="hours a day" label="Hours a day" />
            ) : (
                <Info>From the payroll cycle settings, e.g. {shiftText}.</Info>
            )}
        </Flex>
    );
    const lunchInfo = r.lunchIncl ? (
        <Info>Lunch counts: it’s logged as a Break entry{breaksRecorded ? ', added from Start / End break' : ''}.</Info>
    ) : (
        <Flex align="center" gap={8} wrap="wrap">
            <InputNumber min={0} max={180} value={r.breakMinutes} onChange={n => onChange({ breakMinutes: Number(n ?? 0) })} className="!w-[90px]" aria-label="Lunch not logged" />
            <Text type="secondary" className="text-xs">
                min not logged{breaksRecorded ? '. Breaks recorded with Start / End break are taken off instead, when there are any.' : ''}
            </Text>
        </Flex>
    );
    return (
        <Card
            size="small"
            title={
                <CardTitle
                    title="Hours to log"
                    tip="A timesheet can’t be submitted until these hours are logged. Time over goes towards overtime. Leave and public holidays fill their own hours. Changes apply from next week."
                />
            }
            data-ts-hours
        >
            <Flex vertical gap={12}>
                <Step
                    n={1}
                    label="How are hours checked?"
                    help={day ? 'Each working day is checked on its own.' : 'The week’s total is checked. Days can be longer or shorter.'}
                >
                    <Radio.Group
                        optionType="button"
                        buttonStyle="solid"
                        value={r.tsRule}
                        onChange={e => onChange({ tsRule: e.target.value })}
                        options={[
                            { value: 'day', label: 'Every day' },
                            { value: 'week', label: 'Across the week' },
                        ]}
                        aria-label="How are hours checked"
                    />
                </Step>
                {day ? (
                    <Step n={2} label="Hours each day">
                        {daily}
                    </Step>
                ) : (
                    <>
                        <Step n={2} label="Weekly total">
                            <Radio.Group
                                optionType="button"
                                buttonStyle="solid"
                                value={r.tsWeekMode}
                                onChange={e => onChange({ tsWeekMode: e.target.value })}
                                options={[
                                    { value: 'perday', label: 'Hours a day × working days' },
                                    { value: 'total', label: 'A fixed total' },
                                ]}
                                aria-label="Weekly total"
                            />
                            {total ? (
                                <Hours
                                    value={r.tsWeekMin}
                                    onChange={tsWeekMin => onChange({ tsWeekMin })}
                                    unit="hours, shared over the working days"
                                    label="Hours a week"
                                    max={168}
                                />
                            ) : (
                                daily
                            )}
                        </Step>
                        <Step n={3} label="Minimum each day">
                            <Flex align="center" gap={10} wrap="wrap">
                                <Switch checked={r.tsDayMinOn} onChange={tsDayMinOn => onChange({ tsDayMinOn })} aria-label="Minimum hours each day" />
                                {r.tsDayMinOn ? (
                                    <Flex align="center" gap={8} wrap="wrap">
                                        <Text className="text-xs">At least</Text>
                                        <Hours
                                            value={r.tsDayMinMin}
                                            onChange={tsDayMinMin => onChange({ tsDayMinMin })}
                                            unit="hours every working day"
                                            label="Minimum hours each day"
                                        />
                                    </Flex>
                                ) : (
                                    <Info>Off: any day can be short, as long as the week adds up.</Info>
                                )}
                            </Flex>
                        </Step>
                    </>
                )}
                <Step n={day ? 3 : 4} label="Lunch break">
                    <Flex vertical gap={8}>
                        <Radio.Group
                            optionType="button"
                            buttonStyle="solid"
                            value={r.lunchIncl ? 'in' : 'out'}
                            onChange={e => onChange({ lunchIncl: e.target.value === 'in' })}
                            options={[
                                { value: 'in', label: 'Included in the hours' },
                                { value: 'out', label: 'Not included' },
                            ]}
                            aria-label="Lunch break"
                        />
                        {lunchInfo}
                    </Flex>
                </Step>
                <Text className="rounded-[14px] bg-[var(--peko-info-bg,#eff4ff)] px-3 py-2 text-xs text-[var(--peko-info-text,#1d4ed8)]" data-ts-in-short>
                    <Text strong className="text-xs text-inherit">
                        In short:
                    </Text>{' '}
                    {hoursRuleLine(r, attendanceOn, shiftText)}
                </Text>
            </Flex>
        </Card>
    );
};

export default HoursToLogCard;
