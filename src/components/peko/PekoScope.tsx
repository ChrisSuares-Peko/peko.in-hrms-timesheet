// PROTOTYPE-SETUP (Update 18 Dec: Peko ESS design language; earlier: Peko design language): the one theme layer for
// every Leave, Attendance and Timesheet screen (ESS and Payroll). It nests inside the global Peko theme
// (src/antd.config.tsx) and sets the ESS values: #DF4242 red, Helvetica Neue, 42px controls with 14px corners, 12px
// fields with a neutral focus ring, 28px flat cards, underlined tabs, pill filters, soft table headers, 24px dialogs
// and floating side sheets. Mounted on the ESS layout (EssThemeProvider) and on each Payroll service and settings
// page, so their modals and drawers (portals) inherit it through the ConfigProvider context. What antd tokens can't
// express lives in peko.css. Rules: docs/design/peko-design-language.md.
import { ReactNode } from 'react';

import { ConfigProvider } from 'antd';
import type { ThemeConfig } from 'antd';

import './peko.css';
import { PEKO_COLOR, PEKO_RADIUS } from './pekoTokens';

/** Neutral focus ring on fields (not red). */
const FOCUS_RING = '0 0 0 3px rgba(17,17,17,0.06)';

const FIELD = {
    borderRadius: PEKO_RADIUS.input,
    borderRadiusLG: PEKO_RADIUS.input,
    borderRadiusSM: 10,
    colorBorder: PEKO_COLOR.field,
    hoverBorderColor: PEKO_COLOR.fieldHover,
    activeBorderColor: PEKO_COLOR.fieldFocus,
    activeShadow: FOCUS_RING,
};

export const pekoTheme: ThemeConfig = {
    token: {
        colorPrimary: PEKO_COLOR.primary,
        colorPrimaryHover: PEKO_COLOR.primaryHover,
        colorPrimaryActive: PEKO_COLOR.primaryActive,
        colorPrimaryBg: PEKO_COLOR.primarySurface,
        colorPrimaryBgHover: PEKO_COLOR.primarySurface,
        colorLink: PEKO_COLOR.primaryInk,
        colorLinkHover: PEKO_COLOR.primary,
        colorLinkActive: PEKO_COLOR.primaryActive,
        colorText: PEKO_COLOR.text,
        colorTextHeading: PEKO_COLOR.text,
        colorTextSecondary: PEKO_COLOR.muted,
        colorTextDescription: PEKO_COLOR.muted,
        colorBorder: PEKO_COLOR.border,
        colorBorderSecondary: PEKO_COLOR.border,
        colorSplit: PEKO_COLOR.border,
        colorFillAlter: PEKO_COLOR.subtle,
        colorSuccess: PEKO_COLOR.success,
        colorWarning: PEKO_COLOR.warning,
        colorError: PEKO_COLOR.error,
        colorTextDisabled: PEKO_COLOR.slate400,
        colorBgContainerDisabled: PEKO_COLOR.subtle,
        colorBgMask: 'rgba(17,17,17,0.3)',
        fontSize: 14,
        lineHeight: 22 / 14,
        fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
        controlHeight: 42,
        controlHeightSM: 34,
        controlHeightLG: 46,
        borderRadius: PEKO_RADIUS.control,
        borderRadiusSM: 10,
        borderRadiusLG: PEKO_RADIUS.card,
        controlOutline: 'rgba(17,17,17,0.06)',
    },
    components: {
        Button: {
            borderRadius: PEKO_RADIUS.control,
            borderRadiusSM: PEKO_RADIUS.controlSM,
            borderRadiusLG: PEKO_RADIUS.control,
            paddingInline: 18,
            paddingInlineSM: 13,
            fontWeight: 500,
            primaryShadow: 'none',
            defaultShadow: 'none',
            dangerShadow: 'none',
            // The secondary button: white with a 1px #D9D9D9 line, darker line on hover (not red).
            defaultBorderColor: PEKO_COLOR.control,
            defaultColor: PEKO_COLOR.text,
            defaultBg: '#FFFFFF',
            defaultHoverBorderColor: '#BDBDBD',
            defaultHoverColor: PEKO_COLOR.text,
            defaultHoverBg: '#FFFFFF',
            defaultActiveBorderColor: PEKO_COLOR.slate400,
            defaultActiveColor: PEKO_COLOR.text,
            defaultActiveBg: PEKO_COLOR.subtle,
            textHoverBg: PEKO_COLOR.subtle,
        },
        Input: FIELD,
        InputNumber: FIELD,
        Select: { ...FIELD, optionSelectedBg: PEKO_COLOR.primarySurface, optionSelectedColor: PEKO_COLOR.primaryInk, optionActiveBg: PEKO_COLOR.subtle },
        DatePicker: { ...FIELD, cellActiveWithRangeBg: PEKO_COLOR.primarySurface },
        Card: {
            borderRadiusLG: PEKO_RADIUS.card,
            colorBorderSecondary: PEKO_COLOR.border,
            paddingLG: 26,
            padding: 18,
            bodyPadding: 26,
            bodyPaddingSM: 18,
            headerPadding: 26,
            headerPaddingSM: 18,
            headerFontSize: 16.5,
            headerFontSizeSM: 16,
            fontWeightStrong: 600,
            boxShadowTertiary: 'none',
        },
        Table: {
            headerBg: PEKO_COLOR.subtle,
            headerColor: PEKO_COLOR.muted,
            headerSplitColor: 'transparent',
            headerBorderRadius: 0,
            borderColor: PEKO_COLOR.line,
            rowHoverBg: '#FAFAFA',
            cellPaddingBlock: 13,
            cellPaddingInline: 14,
            cellPaddingBlockMD: 12,
            cellPaddingInlineMD: 12,
            cellFontSize: 14,
            fontWeightStrong: 500,
            rowSelectedBg: PEKO_COLOR.primarySurface,
            rowSelectedHoverBg: PEKO_COLOR.primarySurface,
        },
        Tag: { borderRadiusSM: 999, defaultBg: PEKO_COLOR.track, defaultColor: PEKO_COLOR.slate600, fontSizeSM: 12 },
        Tabs: {
            inkBarColor: PEKO_COLOR.primary,
            itemColor: PEKO_COLOR.muted,
            itemSelectedColor: PEKO_COLOR.text,
            itemHoverColor: PEKO_COLOR.text,
            itemActiveColor: PEKO_COLOR.text,
            titleFontSize: 15,
            horizontalItemGutter: 26,
            horizontalItemPadding: '11px 0',
            lineWidthBold: 2,
            colorBorderSecondary: PEKO_COLOR.border,
        },
        // Pill filters (peko.css draws each item as its own pill; selected = red line, red-soft fill, red text).
        Segmented: {
            trackBg: 'transparent',
            trackPadding: 0,
            itemColor: PEKO_COLOR.textSecondary,
            itemHoverColor: PEKO_COLOR.text,
            itemHoverBg: '#FFFFFF',
            itemActiveBg: '#FFFFFF',
            itemSelectedBg: PEKO_COLOR.primarySurface,
            itemSelectedColor: PEKO_COLOR.primaryInk,
            controlHeight: 34,
            controlHeightSM: 30,
            borderRadius: 999,
            borderRadiusSM: 999,
        },
        Modal: { borderRadiusLG: PEKO_RADIUS.modal, titleFontSize: 19, titleColor: PEKO_COLOR.text, fontWeightStrong: 600 },
        Tooltip: { colorBgSpotlight: PEKO_COLOR.slate900, fontSize: 12, borderRadius: 10 },
        Checkbox: { borderRadiusSM: 5 },
        Radio: { buttonCheckedBg: PEKO_COLOR.primarySurface },
        Drawer: { colorBgElevated: '#FFFFFF', colorSplit: PEKO_COLOR.border, fontWeightStrong: 600, paddingLG: 24 },
        Alert: { borderRadiusLG: PEKO_RADIUS.banner, colorText: PEKO_COLOR.textSecondary },
        Badge: { colorError: PEKO_COLOR.primary },
        Switch: { colorPrimary: PEKO_COLOR.primary, colorPrimaryHover: PEKO_COLOR.primaryHover },
        Breadcrumb: { linkColor: PEKO_COLOR.muted, separatorColor: PEKO_COLOR.faint, lastItemColor: PEKO_COLOR.text, linkHoverColor: PEKO_COLOR.text },
        Empty: { colorTextDescription: PEKO_COLOR.muted },
        Calendar: { itemActiveBg: PEKO_COLOR.primarySurface },
        Progress: { defaultColor: PEKO_COLOR.primary, remainingColor: PEKO_COLOR.track },
        Pagination: { itemActiveBg: PEKO_COLOR.primarySurface, borderRadius: 10 },
        Dropdown: { borderRadiusLG: 14, controlItemBgHover: PEKO_COLOR.subtle },
        Popover: { borderRadiusLG: 18 },
    },
};

/** Class names the scope hands to antd components rendered in portals (modals, drawers) and to cards and alerts. */
const MODAL = { classNames: { content: 'peko-modal', header: 'peko-modal-header', body: 'peko-modal-body', footer: 'peko-modal-footer' } };
const DRAWER = { classNames: { content: 'peko-drawer', header: 'peko-drawer-header', body: 'peko-drawer-body', footer: 'peko-drawer-footer' } };

const PekoScope = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
    <ConfigProvider
        theme={pekoTheme}
        modal={MODAL}
        drawer={DRAWER}
        card={{ className: 'peko-card' }}
        alert={{ className: 'peko-alert' }}
        tag={{ className: 'peko-tag' }}
        segmented={{ className: 'peko-segmented' }}
        tabs={{ className: 'peko-tabs' }}
        switch={{ className: 'peko-switch' }}
    >
        <div className={`peko-scope w-full min-w-0 ${className}`}>{children}</div>
    </ConfigProvider>
);

export default PekoScope;
