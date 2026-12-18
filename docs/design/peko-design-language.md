# Peko ESS design language — Leave, Attendance and Timesheet

PROTOTYPE-SETUP (Update 18 Dec 2026). One look for every Leave, Attendance and Timesheet screen: ESS (Overview,
Attendance & Timesheet, Leave, My team), the Payroll service pages (Attendance, Timesheet, Leave, Overtime,
Reimbursements, Employees), Payroll settings, their drawers and dialogs, and the app shell around them.

Source of truth: the design team's files `docs/design/Peko_ESS.html` and `docs/design/Peko_Timesheet.html`, and the
last CSS layer of `docs/prototypes/timesheet-prototype.html` ("Peko ESS design language"). `leave-prototype.html` is
out of date for look and feel. This replaces the earlier Peko One values (#FF4F4F red, 8px cards with a shadow,
36px controls, Roboto).

## Where it lives

| Piece | File | What it holds |
|---|---|---|
| Tokens | `src/components/peko/pekoTokens.ts` | colours, radii, the six status pairs, class strings for hand-built cards and stats |
| Theme scope | `src/components/peko/PekoScope.tsx` | one `ConfigProvider` nested in the global theme (component tokens + class names for modal, drawer, card, tag, alert, segmented, tabs, switch) |
| Scoped CSS | `src/components/peko/peko.css` | CSS variables (`--peko-*`) and what tokens can't say: flat cards, KPI strip, pill filters and toggles, chips with a dot, tables, dialogs, floating side sheets |
| KPI strip | `src/components/peko/KpiStrip.tsx` | one card split into equal columns; put `CountTile`s inside |
| Status chip | `src/components/peko/StatusTag.tsx` | the one status pill (`tone`, or an antd preset `color` mapped onto the six pairs) |
| Page header | `src/components/peko/PageHeader.tsx` | `PekoBackLink`, `PekoPageHeader`, `PekoTabRow`, `PekoTabLabel`, `PekoSectionTabs` |
| ESS names | `src/components/ess/essTokens.ts`, `EssThemeProvider.tsx`, `ess.css` | the ESS aliases of the same values; the ESS layout renders `PekoScope` |
| App shell | `src/prototype/persona/essNav.css`, `src/layouts/DashboardLayout.tsx`, `Sidebar.tsx` | 248px sidebar, 68px top bar and logo row, nav items |

`PekoScope` wraps the ESS layout (`EssLayout`) and, in `src/routes/sections/payroll.tsx`, the Payroll dashboard, every
service page and Payroll settings. Modals and drawers inherit it through the ConfigProvider context. Hand-built
blocks use the CSS variables (`var(--peko-…)`), never raw hex values.

## Values

| Token | Value |
|---|---|
| Page | white; font "Helvetica Neue", Helvetica, Arial |
| Text | #111111; secondary #344054; muted #6B7280; faint #A0A4AB |
| Red | #DF4242; hover #E65959; soft #FDEDED; text on soft / links #C93535 |
| Lines | hairline #EAEAEA (cards, tabs); row lines #F0F0F0; control line #D9D9D9; field #E4E4E0 |
| Fills | soft #F7F7F7 (table header, quiet panels); track #F2F2F2 |
| Green / amber / blue | #12A150 · #E8F7EE · #0E8442 / #B5650B · #FEF4E6 · #9A5508 / #2F6FED · #EEF3FE · #1F4FB8 |
| Radii | cards 28px (18px at ≤860px); inner blocks 20px; notes 14px; banners 16px; buttons 14px (small 11px); fields 12px; dialogs 24px |

## Rules

| # | Element | Spec | How |
|---|---|---|---|
| 1 | App shell | 68px top bar and sidebar logo row with a hairline under them; 248px sidebar; nav items 44px, 14px corners, #344054; hover soft fill; current item red-soft with red text; sub-items 38px in a hairline rail, the current one red text without a fill; counts as red pills | `essNav.css` (`ess-nav-menu`, `peko-shell-*`) |
| 2 | Page tabs | underline; 15px medium; muted, selected #111 with a 2px red line; 26px apart; hairline under the bar; counts as red-soft pills | theme `Tabs` tokens, `peko-tabs`, `PekoTabLabel` |
| 3 | Sub-tabs, filters, toggles | separate 34px pills with 6px gaps; white with a hairline; selected red line + red-soft + red text | `Segmented` (`peko-segmented`), radio button groups (peko.css) |
| 4 | Cards | white, 1px #EAEAEA, 28px corners, no shadow, 26px padding; titles 16.5px semibold | antd `Card` (`peko-card`), hand-built `PEKO_CARD` / `ESS_CARD` (`peko-panel`), table cards `peko-table-card` |
| 5 | KPI strips | one card split into columns with hairline dividers; label 13px muted, value 26px semibold (19px on phones); 2-up at ≤1020px | `KpiStrip` + `CountTile` |
| 6 | Buttons | 42px, 14px corners; primary red (Approve too); secondary white with a #D9D9D9 line, darker line on hover; small 34px / 11px; links #C93535; pressed shrinks to 97% | theme `Button` tokens, `peko-approve` |
| 7 | Fields | 42px, 12px corners, #E4E4E0 border, hover #C4C6CA, focus #8F9298 with a neutral ring; labels 13.5px semibold | theme `Input` / `Select` / `DatePicker` tokens |
| 8 | Tables | full width; header #F7F7F7, 12.5px medium muted; rows 13px padding with #F0F0F0 lines, none under the last row; first / last cells 26px in (18px on phones) | theme `Table` tokens, peko.css |
| 9 | Status chips | 24px pills with a 6px dot in the text colour; success #E8F7EE/#0E8442, warning #FEF4E6/#9A5508, error #FDEDED/#C93535, info #EEF3FE/#1F4FB8, leave #F4F0FE/#6D28D9, neutral #F2F4F7/#475467 | `StatusTag` |
| 10 | Banners | 16px corners, soft fill, no border; title in the accent colour | antd `Alert` + `peko-alert` |
| 11 | Dialogs | 24px corners; 19px semibold title, no line under it; hairline above the footer | `peko-modal-*` |
| 12 | Side sheets | float 10px in from the edge with 28px corners; a 92% bottom sheet on phones | `peko-drawer` (from PekoScope) |
| 13 | Switches | red when on | `peko-switch` |
| 14 | Calendars | keep their status colours and legends | unchanged colour maps |
| 15 | Layout | content up to 1264px; 16px page padding at ≤860px | `.peko-scope` |
