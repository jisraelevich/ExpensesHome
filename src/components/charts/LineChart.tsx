import { useState } from 'react';
import { compactNumber } from '../../utils/reportData';
import './charts.css';

export interface LineSeries {
  name: string;
  color: string;
  values: (number | null)[];
}

interface LineChartProps {
  labels: string[];
  series: LineSeries[];
  format: (value: number, seriesName: string) => string;
  height?: number;
}

const WIDTH = 720;
const MARGIN = { top: 14, right: 14, bottom: 28, left: 52 };

/** SVG line chart. Missing values (null) are skipped and the line is drawn across the gap. */
export default function LineChart({ labels, series, format, height = 260 }: LineChartProps) {
  const [hover, setHover] = useState<number | null>(null);

  const values = series.flatMap((s) => s.values.filter((v): v is number => v !== null && Number.isFinite(v)));
  if (values.length === 0) return <div className="chart-empty">No data to show</div>;

  const plotW = WIDTH - MARGIN.left - MARGIN.right;
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const step = plotW / Math.max(labels.length - 1, 1);
  const x = (i: number) => MARGIN.left + (labels.length === 1 ? plotW / 2 : step * i);

  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min = min * 0.9;
    max = max * 1.1 || 1;
  }
  const pad = (max - min) * 0.1;
  min = Math.max(0, min - pad);
  max = max + pad;
  const y = (v: number) => MARGIN.top + plotH - ((v - min) / (max - min)) * plotH;
  const ticks = [0, 1, 2, 3, 4].map((i) => min + ((max - min) / 4) * i);

  const tooltipLeft = hover === null ? 0 : Math.min(Math.max((x(hover) / WIDTH) * 100, 14), 86);

  return (
    <div>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label="Line chart">
          {ticks.map((t, i) => (
            <g key={i}>
              <line className="chart-grid-line" x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(t)} y2={y(t)} />
              <text className="chart-axis-text" x={MARGIN.left - 6} y={y(t) + 4} textAnchor="end">
                {compactNumber(t)}
              </text>
            </g>
          ))}

          {labels.map((label, i) => (
            <text key={label + i} className="chart-axis-text" x={x(i)} y={height - 8} textAnchor="middle">
              {label}
            </text>
          ))}

          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={MARGIN.top} y2={MARGIN.top + plotH} stroke="#ccc" strokeDasharray="3 3" />
          )}

          {series.map((ser) => {
            const points = ser.values
              .map((v, i) => (v !== null && Number.isFinite(v) ? { i, v: v as number } : null))
              .filter((p): p is { i: number; v: number } => p !== null);
            return (
              <g key={ser.name}>
                <polyline
                  fill="none"
                  stroke={ser.color}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  points={points.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')}
                />
                {points.map((p) => (
                  <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={hover === p.i ? 5 : 3.5} fill="#fff" stroke={ser.color} strokeWidth={2} />
                ))}
              </g>
            );
          })}

          {labels.map((label, i) => (
            <rect
              key={label + i}
              x={x(i) - step / 2}
              y={MARGIN.top}
              width={step || plotW}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onTouchStart={() => setHover(i)}
            />
          ))}
        </svg>

        {hover !== null && (
          <div className="chart-tooltip" style={{ left: `${tooltipLeft}%` }}>
            <div className="chart-tooltip-title">{labels[hover]}</div>
            {series.map((ser) => {
              const v = ser.values[hover];
              return (
                <div className="chart-tooltip-row" key={ser.name}>
                  <span>
                    <span className="chart-legend-swatch" style={{ background: ser.color, marginRight: 5 }} />
                    {ser.name}
                  </span>
                  <span>{v === null || v === undefined ? '-' : format(v, ser.name)}</span>
                </div>
              );
            })}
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
