// PROTOTYPE-SETUP (Timesheet update, 18 Dec): My team → Team timesheets, from the prototype's TeamTsHub. Three sub-tabs:
//   To approve (n) ...... what's waiting for the manager, sorted (src/domains/attendanceTimesheet/review/TsToApprove)
//   Team timesheets ..... every direct report's week (review/TsBoard)
//   Reports ............. by person, by project and sub code (review/TsReports)
// Opens on To approve while something waits, else on Team timesheets. The sub-tab is kept in ?sub=.
import { Segmented } from 'antd';
import { useSearchParams } from 'react-router-dom';

import { useDevPage } from '@src/prototype/devNotes/devPage';

import TsBoard from '../review/TsBoard';
import TsReports from '../review/TsReports';
import TsToApprove from '../review/TsToApprove';
import type { AtsMode } from '../types';

export type TeamTsSub = 'approve' | 'board' | 'reports';
const SUBS: TeamTsSub[] = ['approve', 'board', 'reports'];

const TeamTimesheetsHub = ({ waiting, mode, onChanged }: { waiting: number; mode: AtsMode; onChanged?: () => void }) => {
    const [params, setParams] = useSearchParams();
    const asked = params.get('sub') as TeamTsSub | null;
    const fallback: TeamTsSub = waiting ? 'approve' : 'board';
    const sub: TeamTsSub = asked && SUBS.includes(asked) ? asked : fallback;
    useDevPage(`ess:team:teamts:${sub}`);
    const setSub = (v: TeamTsSub) => {
        const next = new URLSearchParams(params);
        next.set('sub', v);
        setParams(next, { replace: true });
    };
    return (
        <div className="min-w-0" data-team-ts-hub={sub}>
            <div className="mb-4 max-w-full overflow-x-auto">
                <Segmented<TeamTsSub>
                    value={sub}
                    onChange={setSub}
                    aria-label="Team timesheets"
                    options={[
                        { value: 'approve', label: `To approve${waiting ? ` (${waiting})` : ''}` },
                        { value: 'board', label: 'Team timesheets' },
                        { value: 'reports', label: 'Reports' },
                    ]}
                />
            </div>
            {sub === 'approve' && <TsToApprove audience="manager" mode={mode} onChanged={onChanged} />}
            {sub === 'board' && <TsBoard audience="manager" onChanged={onChanged} />}
            {sub === 'reports' && <TsReports audience="manager" />}
        </div>
    );
};

export default TeamTimesheetsHub;
