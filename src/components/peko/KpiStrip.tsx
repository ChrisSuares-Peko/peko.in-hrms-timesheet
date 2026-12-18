// PROTOTYPE-SETUP (Update 18 Dec: Peko ESS design language): a KPI strip — one card split into equal columns with
// hairline dividers (peko.css `.peko-kpis`); two columns at 1020px and below. Put CountTile (or any block) inside.
import { Children, type CSSProperties, type ReactNode } from 'react';

type Props = { children: ReactNode; className?: string } & Record<`data-${string}`, unknown>;

const KpiStrip = ({ children, className = '', ...data }: Props) => {
    const n = Children.toArray(children).filter(Boolean).length;
    return (
        <div className={`peko-kpis ${className}`} style={{ '--peko-kpi-n': n } as CSSProperties} data-kpi-n={n} {...data}>
            {children}
        </div>
    );
};

export default KpiStrip;
