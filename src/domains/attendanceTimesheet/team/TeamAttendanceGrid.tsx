// PROTOTYPE-SETUP (Attendance module): My team → Team attendance — the same component and views as Payroll →
// Attendance → Monthly summary, limited to the manager's team: month navigation ("Month to date"), Legend (calendar
// view), Calendar / Table (remembered per browser, default Calendar) and "Download attendance report" (whole team /
// one employee / choose employees; daily records or monthly summary). No department filter. A cell (or a table row)
// opens that day's record: times, breaks, locations, disputes and the audit trail.
import { useState } from 'react';

import { Button } from 'antd';

import { getTeamAttendanceExport, getTeamAttendanceMonth, getTeamDayRecord } from '../api';
import AttendanceDownloadModal from '../components/AttendanceDownloadModal';
import { useAtsScope } from '../hooks/useAtsScope';
import { MonthlySummary } from '../payroll/admin/AdminAttendanceTabs';
import type { PersonRef } from '../types';

const TeamAttendanceGrid = () => {
    const scope = useAtsScope();
    const [people, setPeople] = useState<PersonRef[]>([]);
    const [downloading, setDownloading] = useState(false);

    return (
        <div className="flex min-w-0 flex-col gap-3" data-team-attendance>
            <MonthlySummary
                showDept={false}
                loadMonth={month => getTeamAttendanceMonth(scope, month)}
                loadRecord={(id, date) => getTeamDayRecord(scope, id, date)}
                onLoaded={v => setPeople(v.rows.map(r => r.employee))}
                emptyText="No one reports to you yet."
                actions={
                    <Button onClick={() => setDownloading(true)} disabled={!people.length} data-download-report>
                        Download attendance report
                    </Button>
                }
            />
            <AttendanceDownloadModal
                open={downloading}
                title="Download attendance report"
                fileStem="team-attendance"
                people={people}
                onClose={() => setDownloading(false)}
                fetchExport={p => getTeamAttendanceExport(scope, p)}
            />
        </div>
    );
};

export default TeamAttendanceGrid;
