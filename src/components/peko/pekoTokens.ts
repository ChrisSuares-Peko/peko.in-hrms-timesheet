// PROTOTYPE-SETUP (Update 18 Dec: Peko ESS design language; earlier: Peko design language, Peko One): the values every
// Leave, Attendance and Timesheet screen (ESS and Payroll) shares, from the design team's ESS files
// (docs/design/Peko_ESS.html, Peko_Timesheet.html) and the prototype's last CSS layer: white page, Helvetica Neue,
// red #DF4242 (hover #E65959, soft #FDEDED, text #C93535), hairline #EAEAEA, soft fill #F7F7F7, green #12A150,
// amber #B5650B; 28px flat cards, 42px / 14px buttons, pill chips with a dot.
// NOTE: the global Payroll theme (src/antd.config.tsx) still uses #FF3A3A; screens in scope use #DF4242 through
// PekoScope (flagged in the run report).
// antd components get these through PekoScope (one ConfigProvider nested in the global theme). Hand-built blocks use
// the CSS variables from peko.css (`var(--peko-…)`), never raw hex values; the class strings below use them too.

export const PEKO_COLOR = {
    primary: '#DF4242',
    primaryHover: '#E65959',
    /** Pressed, and red text on a red-soft fill (current nav item, selected pill, red chip). */
    primaryActive: '#C93535',
    primaryInk: '#C93535',
    /** Tints: red-soft (selected and current fills), light (hover fills), medium (borders on tinted blocks). */
    primarySurface: '#FDEDED',
    primaryTint: '#FDEDED',
    primaryBorder: '#F5C2C2',
    /** Neutrals (names kept from Peko One; values from the ESS design language). */
    slate50: '#F7F7F7',
    slate100: '#F2F2F2',
    slate200: '#EAEAEA',
    slate300: '#D9D9D9',
    slate400: '#A0A4AB',
    slate500: '#6B7280',
    slate600: '#475467',
    slate700: '#344054',
    slate900: '#111111',
    /** Body text and values. */
    text: '#111111',
    /** Page titles. */
    title: '#111111',
    /** Descriptions, helper text, stat labels, table headers. */
    muted: '#6B7280',
    /** Placeholders, separators, the quietest text. */
    faint: '#A0A4AB',
    /** Secondary body text (nav items, pill filters, table cells). */
    textSecondary: '#344054',
    /** Hairline: card, table and tab-bar borders. */
    border: '#EAEAEA',
    /** Row lines inside tables and lists. */
    line: '#F0F0F0',
    /** Soft fill: table header, row hover, quiet panels, banners. */
    subtle: '#F7F7F7',
    /** Neutral chip and track background. */
    track: '#F2F2F2',
    /** Secondary button outline. */
    control: '#D9D9D9',
    /** Field border, hover border, focus border. */
    field: '#E4E4E0',
    fieldHover: '#C4C6CA',
    fieldFocus: '#8F9298',
    /** Quick action icon square. */
    iconBg: '#FDEDED',
    icon: '#DF4242',
    /** The info icon next to labels. */
    infoIcon: '#A0A4AB',
    success: '#12A150',
    warning: '#B5650B',
    error: '#DF4242',
} as const;

/** ESS design language: cards are flat (hairline border, no shadow). Kept as names for older callers. */
export const PEKO_CARD_SHADOW = 'none';
export const PEKO_CARD_SHADOW_HOVER = '0 10px 30px -12px rgba(0,0,0,0.18)';

/** Buttons 14px (small 11px); fields 12px; cards 28px (18px on phones); day cells 10px; dialogs 24px. */
export const PEKO_RADIUS = { control: 14, controlSM: 11, input: 12, card: 28, cardPhone: 18, cell: 10, modal: 24, banner: 16 } as const;

/** Status chip colour pairs. One map for every screen in scope. */
export type StatusTone = 'success' | 'warning' | 'error' | 'info' | 'leave' | 'neutral';

export const STATUS_TONE: Record<StatusTone, { bg: string; ink: string }> = {
    success: { bg: '#E8F7EE', ink: '#0E8442' },
    warning: { bg: '#FEF4E6', ink: '#9A5508' },
    error: { bg: '#FDEDED', ink: '#C93535' },
    info: { bg: '#EEF3FE', ink: '#1F4FB8' },
    leave: { bg: '#F4F0FE', ink: '#6D28D9' },
    neutral: { bg: '#F2F4F7', ink: '#475467' },
};

// ---- Tailwind class strings (hand-built blocks; colours from the CSS variables) ---------------------------------

/** Card: white, hairline border, 28px corners (18px on phones), no shadow, 26px padding (18px on phones). peko.css. */
export const PEKO_CARD = 'peko-panel';
/** Inner bordered block inside a card. */
export const PEKO_INNER = 'rounded-[20px] border border-solid border-[var(--peko-border)] bg-white p-4';
/** Quiet grey panel (soft fill, no border). */
export const PEKO_PANEL = 'rounded-[20px] bg-[var(--peko-subtle)] p-4 sm:p-5';

/** Type scale (ESS design language): page titles 20/28 semibold; card titles 16.5 semibold; body 14/22; hints 12/18. */
export const PEKO_PAGE_TITLE = 'text-xl leading-7 font-semibold text-[var(--peko-title)]';
export const PEKO_PAGE_DESCRIPTION = 'text-sm leading-[22px] text-[var(--peko-muted)]';
export const PEKO_SECTION_TITLE = 'text-lg leading-[26px] font-semibold text-[var(--peko-text)]';
export const PEKO_CARD_TITLE = 'text-[16.5px] leading-6 font-semibold text-[var(--peko-text)]';
export const PEKO_HELPER = 'text-xs leading-[18px] text-[var(--peko-muted)]';
export const PEKO_LABEL = 'text-[13px] font-medium text-[var(--peko-text)]';
export const PEKO_STAT_LABEL = 'text-[13px] text-[var(--peko-muted)]';
export const PEKO_STAT_VALUE = 'text-[26px] max-[860px]:text-[19px] font-semibold tracking-[-0.02em] text-[var(--peko-text)]';
