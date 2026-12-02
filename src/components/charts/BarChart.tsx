import { useState } from 'react';
import { compactNumber } from '../../utils/reportData';
import './charts.css';

export interface BarSeries {
  name: string;
  color: string;
  values: number[];
}

interface BarChartProps {
  labels: string[];
  series: BarSeries[];
  mode?: 'stacked' | 'grouped';
  /** Formats a value for tooltips */
  format: (value: number) => string;
  height?: number;
}

const WIDTH = 720;
const MARGIN = { top: 12, right: 8, bottom: 28, left: 52 };

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const f = value / exp;
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nf * exp;
}

/** SVG bar chart (stacked or grouped) with hover tooltip and legend */
export default function BarChart({ labels, series, mode = 'stacked', format, height = 280 }: BarChartProps) {
  const [hover, setHover] = useState<number | null>(null);

  const plotW = WIDTH - MARGIN.left - MARGIN.right;
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const band = plotW / Math.max(labels.length, 1);

  const columnTotals = labels.map((_, i) => series.reduce((s, ser) => s + Math.max(ser.values[i] ?? 0, 0), 0));
  const rawMax =
    mode === 'stacked'
      ? Math.max(...columnTotals, 0)
      : Math.max(...series.flatMap((s) => s.values.map((v) => Math.max(v ?? 0, 0))), 0);

  if (rawMax <= 0) return <div className="chart-empty">No data to show</div>;

  const max = niceMax(rawMax);
  const y = (v: number) => MARGIN.top + plotH - (Math.max(v, 0) / max) * plotH;
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);

  const tooltipLeft = hover === null ? 0 : Math.min(Math.max(((MARGIN.left + band * (hover + 0.5)) / WIDTH) * 100, 14), 86);

  return (
    <div>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label="Bar chart">
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid-line" x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(t)} y2={y(t)} />
              <text className="chart-axis-text" x={MARGIN.left - 6} y={y(t) + 4} textAnchor="end">
                {compactNumber(t)}
              </text>
            </g>
          ))}

          {labels.map((label, i) => {
            const x0 = MARGIN.left + band * i;
            let stackTop = 0;
            return (
              <g key={label + i} opacity={hover === null || hover === i ? 1 : 0.55}>
                {mode === 'stacked'
                  ? series.map((ser) => {
                      const v = Math.max(ser.values[i] ?? 0, 0);
                      if (v <= 0) return null;
                      const barW = band * 0.62;
                      const rect = (
                        <rect
                          key={ser.name}
                          x={x0 + (band - barW) / 2}
                          y={y(stackTop + v)}
                          width={barW}
                          height={y(stackTop) - y(stackTop + v)}
                          fill={ser.color}
                        />
                      );
                      stackTop += v;
                      return rect;
                    })
                  : series.map((ser, si) => {
                      const v = Math.max(ser.values[i] ?? 0, 0);
                      const groupW = band * 0.8;
                      const barW = groupW / series.length;
                      return (
                        <rect
                          key={ser.name}
                          x={x0 + (band - groupW) / 2 + si * barW}
                          y={y(v)}
                          width={Math.max(barW - 2, 1)}
                          height={y(0) - y(v)}
                          fill={ser.color}
                        />
                      );
                    })}
                <text className="chart-axis-text" x={x0 + band / 2} y={height - 8} textAnchor="middle">
                  {label}
                </text>
                <rect
                  x={x0}
                  y={MARGIN.top}
                  width={band}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onTouchStart={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>

        {hover !== null && (
          <div className="chart-tooltip" style={{ left: `${tooltipLeft}%` }}>
            <div className="chart-tooltip-title">{labels[hover]}</div>
            {series.map((ser) => (
              <div className="chart-tooltip-row" key={ser.name}>
                <span>
                  <span className="chart-legend-swatch" style={{ background: ser.color, marginRight: 5 }} />
                  {ser.name}
                </span>
                <span>{format(ser.values[hover] ?? 0)}</span>
              </div>
            ))}
            {mode === 'stacked' && (
              <div className="chart-tooltip-row" style={{ borderTop: '1px solid #555', marginTop: 3, paddingTop: 3 }}>
                <span>Total</span>
                <span>{format(columnTotals[hover])}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="chart-legend">
        {series.map((ser) => (
          <span className="chart-legend-item" key={ser.name}>
            <span className="chart-legend-swatch" style={{ background: ser.color }} />
            {ser.name}
          </span>
        ))}
      </div>
    </div>
  );
}
