import { useState } from 'react';
import './charts.css';

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  slices: DonutSlice[];
  /** Text in the middle when nothing is hovered */
  centerLabel: string;
  format: (value: number) => string;
  size?: number;
}

const RADIUS = 70;
const STROKE = 28;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** SVG donut chart; hovering a slice shows its name, value and share in the center */
export default function DonutChart({ slices, centerLabel, format, size = 240 }: DonutChartProps) {
  const [hover, setHover] = useState<number | null>(null);

  const visible = slices.filter((s) => s.value > 0);
  const total = visible.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) return <div className="chart-empty">No data to show</div>;

  let offset = 0;
  const active = hover !== null ? visible[hover] : null;

  return (
    <div className="chart-wrap" style={{ maxWidth: size, margin: '0 auto' }}>
      <svg viewBox="0 0 200 200" role="img" aria-label="Donut chart">
        <g transform="rotate(-90 100 100)">
          {visible.map((slice, i) => {
            const length = (slice.value / total) * CIRCUMFERENCE;
            const circle = (
              <circle
                key={slice.label}
                cx={100}
                cy={100}
                r={RADIUS}
                fill="none"
                stroke={slice.color}
                strokeWidth={hover === i ? STROKE + 6 : STROKE}
                strokeDasharray={`${length} ${CIRCUMFERENCE - length}`}
                strokeDashoffset={-offset}
                opacity={hover === null || hover === i ? 1 : 0.5}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onTouchStart={() => setHover(i)}
              >
                <title>{`${slice.label}: ${format(slice.value)}`}</title>
              </circle>
            );
            offset += length;
            return circle;
          })}
        </g>
        <text x={100} y={active ? 90 : 96} textAnchor="middle" style={{ fontSize: 10, fill: '#888' }}>
          {active ? active.label.slice(0, 22) : centerLabel}
        </text>
        <text x={100} y={active ? 106 : 114} textAnchor="middle" style={{ fontSize: 14, fontWeight: 700, fill: '#222' }}>
          {format(active ? active.value : total)}
        </text>
        {active && (
          <text x={100} y={121} textAnchor="middle" style={{ fontSize: 11, fill: '#666' }}>
            {((active.value / total) * 100).toFixed(1)}%
          </text>
        )}
      </svg>
    </div>
  );
}
