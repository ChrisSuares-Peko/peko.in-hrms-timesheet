// PROTOTYPE-SETUP (ESS design, Slice 1; Update 18 Dec: Peko ESS design language): the ESS names for the shared Peko
// values (src/components/peko/pekoTokens.ts). Kept so existing ESS blocks pick up the look without renaming: cards
// are 28px (18px on phones) with a 1px #EAEAEA hairline and no shadow, text is #111111 / #6B7280, red is #DF4242.
// See docs/design/peko-design-language.md.
import { PEKO_CARD, PEKO_CARD_SHADOW, PEKO_COLOR, PEKO_INNER, PEKO_PAGE_DESCRIPTION, PEKO_PAGE_TITLE, PEKO_PANEL } from '@src/components/peko/pekoTokens';

export const ESS_COLOR = {
    red: PEKO_COLOR.primary,
    redSoft: PEKO_COLOR.primarySurface,
    text: PEKO_COLOR.text,
    textSecondary: PEKO_COLOR.textSecondary,
    textTertiary: PEKO_COLOR.muted,
    border: PEKO_COLOR.border,
    borderSoft: PEKO_COLOR.line,
    tile: PEKO_COLOR.iconBg,
    panel: PEKO_COLOR.subtle,
    /** Status blocks (Overview today panel): Peko status tag pairs. */
    statusIdle: PEKO_COLOR.track,
    statusOnTime: '#E8F7EE',
    statusOnTimeInk: '#0E8442',
    statusLate: '#FEF4E6',
    statusLateInk: '#9A5508',
    statusDone: PEKO_COLOR.track,
    blueSoft: '#EEF3FE',
    blueInk: '#1F4FB8',
} as const;

export const ESS_RADIUS = { card: 28, inner: 20, tile: 20, block: 16, control: 14, table: 28 } as const;

export const ESS_SHADOW = PEKO_CARD_SHADOW;

/** Spacing scale (px): 24 between sections, 16 between cards. */
export const ESS_SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

// ---- Tailwind class strings (hand-built blocks) ------------------------------------------------------------

export const ESS_CARD = PEKO_CARD;
export const ESS_INNER = PEKO_INNER;
export const ESS_PANEL = PEKO_PANEL;
export const ESS_PANEL_ITEM = 'rounded-[14px] bg-white px-4 py-3';

export const ESS_PAGE_TITLE = PEKO_PAGE_TITLE;
export const ESS_PAGE_SUBTITLE = PEKO_PAGE_DESCRIPTION;
export const ESS_SECTION_TITLE = 'text-[16.5px] font-semibold text-[var(--peko-text)]';
export const ESS_SECTION_LINK = 'text-sm font-medium text-[var(--peko-primary-ink)] hover:underline underline-offset-[3px]';
export const ESS_CARD_TITLE = 'text-[16.5px] font-semibold text-[var(--peko-text)]';
export const ESS_LABEL = 'text-[13px] text-[var(--peko-muted)]';
export const ESS_VALUE = 'text-base font-medium text-[var(--peko-text)]';
export const ESS_BODY = 'text-sm text-[var(--peko-text)]';
export const ESS_MUTED = 'text-sm text-[var(--peko-muted)]';
export const ESS_CAPTION = 'text-xs text-[var(--peko-muted)]';
export const ESS_GROUP_LABEL = 'text-[11px] font-medium uppercase tracking-wide text-[var(--peko-muted)]';

/** Main action button: full width, theme height (42px). */
export const ESS_BUTTON = 'font-medium';
