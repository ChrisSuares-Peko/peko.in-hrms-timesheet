// PROTOTYPE-SETUP (Update 18 Dec: Peko ESS design language): pins the design values and the shared pieces every Leave,
// Attendance and Timesheet screen uses, so a change to the look is a deliberate one (logged in docs/progress.md).
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import KpiStrip from '../KpiStrip';
import { pekoTheme } from '../PekoScope';
import { PEKO_CARD, PEKO_COLOR, PEKO_RADIUS, STATUS_TONE } from '../pekoTokens';
import StatusTag from '../StatusTag';

describe('ESS design language tokens', () => {
    it('uses the ESS red, hairline, soft fill, green and amber', () => {
        expect(PEKO_COLOR.primary).toBe('#DF4242');
        expect(PEKO_COLOR.primaryHover).toBe('#E65959');
        expect(PEKO_COLOR.primarySurface).toBe('#FDEDED');
        expect(PEKO_COLOR.primaryInk).toBe('#C93535');
        expect(PEKO_COLOR.border).toBe('#EAEAEA');
        expect(PEKO_COLOR.subtle).toBe('#F7F7F7');
        expect(PEKO_COLOR.success).toBe('#12A150');
        expect(PEKO_COLOR.warning).toBe('#B5650B');
    });

    it('sets 42px controls with 14px corners, 28px cards, 24px dialogs and Helvetica Neue', () => {
        expect(pekoTheme.token?.controlHeight).toBe(42);
        expect(pekoTheme.token?.controlHeightSM).toBe(34);
        expect(pekoTheme.token?.fontFamily).toMatch(/^"Helvetica Neue"/);
        expect(PEKO_RADIUS.control).toBe(14);
        expect(PEKO_RADIUS.card).toBe(28);
        expect(PEKO_RADIUS.modal).toBe(24);
        expect(pekoTheme.components?.Card?.boxShadowTertiary).toBe('none');
        expect(PEKO_CARD).toBe('peko-panel');
    });

    it('keeps fields on a neutral focus ring, not red', () => {
        expect(pekoTheme.components?.Input?.activeBorderColor).toBe('#8F9298');
        expect(pekoTheme.components?.Input?.activeShadow).toBe('0 0 0 3px rgba(17,17,17,0.06)');
    });

    it('draws status chips in the six soft pairs', () => {
        expect(STATUS_TONE.success).toEqual({ bg: '#E8F7EE', ink: '#0E8442' });
        expect(STATUS_TONE.error).toEqual({ bg: '#FDEDED', ink: '#C93535' });
        expect(STATUS_TONE.warning).toEqual({ bg: '#FEF4E6', ink: '#9A5508' });
    });
});

describe('shared pieces', () => {
    it('KpiStrip is one card split into as many columns as it has blocks', () => {
        render(
            <KpiStrip data-testid="strip">
                <div>a</div>
                <div>b</div>
                {null}
                <div>c</div>
            </KpiStrip>
        );
        const strip = screen.getByTestId('strip');
        expect(strip.className).toContain('peko-kpis');
        expect(strip.getAttribute('data-kpi-n')).toBe('3');
        expect(strip.style.getPropertyValue('--peko-kpi-n')).toBe('3');
    });

    it('StatusTag is a pill (the dot comes from peko.css) in the tone of an antd preset colour', () => {
        render(<StatusTag color="green">Approved</StatusTag>);
        const tag = screen.getByText('Approved');
        expect(tag.className).toContain('peko-status-tag');
        expect(tag.getAttribute('data-tone')).toBe('success');
    });
});
