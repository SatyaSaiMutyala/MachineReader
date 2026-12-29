import { useState } from 'react';
import { shortTime } from '../format.js';

const W = 300;
const H = 120;
const LEFT = 40;
const RIGHT = 10;
const TOP = 10;
const BOTTOM = 20;

// One test over time, oldest first. Each point: { value (as sent), time, range (optional [low, high]), outside }.
export default function Trend({ title, unit, points }) {
  const [hovered, setHovered] = useState(null);
  const values = points.map((p) => Number(p.value));
  const ranges = points.map((p) => p.range?.map(Number));
  const all = [...values, ...ranges.flatMap((r) => r ?? [])];
  const spread = Math.max(...all) - Math.min(...all) || Math.abs(all[0]) * 0.1 || 1;
  const min = Math.min(...all) - spread * 0.12;
  const max = Math.max(...all) + spread * 0.12;

  const step = (W - LEFT - RIGHT) / points.length;
  const x = (i) => LEFT + step * (i + 0.5);
  const y = (value) => TOP + ((max - value) / (max - min)) * (H - TOP - BOTTOM);

  const active = points[hovered] ? hovered : points.length - 1;
  const shown = points[active];
  const latestRange = points.at(-1).range;
  const digits = Math.max(...points.map((p) => p.value.split('.')[1]?.length ?? 0));
  const ticks = latestRange ?? (values.length > 1 && Math.min(...values) !== Math.max(...values)
    ? [Math.min(...values).toFixed(digits), Math.max(...values).toFixed(digits)] : [points[0].value]);

  const handleMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * W;
    setHovered(Math.min(Math.max(Math.floor((position - LEFT) / step), 0), points.length - 1));
  };

  return (
    <section className="trend">
      <div className="trend-head">
        <h2>{title} {unit !== title && <small className="muted">{unit}</small>}</h2>
        <p><strong>{shown.value}</strong> <span className="muted">{shortTime(shown.time)}</span></p>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title}, last ${points.length} values. The table below lists them.`}
        onPointerMove={handleMove}
        onPointerLeave={() => setHovered(null)}
      >
        {ranges.map((range, i) => range && (
          <rect key={i} className="band" x={LEFT + step * i} width={step + 0.5} y={y(range[1])} height={y(range[0]) - y(range[1])} />
        ))}
        {ticks.map((tick) => (
          <g key={tick}>
            <line className="limit" x1={LEFT} x2={W - RIGHT} y1={y(Number(tick))} y2={y(Number(tick))} />
            <text x={LEFT - 5} y={y(Number(tick)) + 4} textAnchor="end">{tick}</text>
          </g>
        ))}
        {hovered !== null && <line className="guide" x1={x(active)} x2={x(active)} y1={TOP} y2={H - BOTTOM} />}
        <polyline className="line" points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        {points.map((point, i) => (point.outside || i === active || points.length <= 15) && (
          <circle key={i} className={point.outside ? 'point outside' : 'point'} cx={x(i)} cy={y(values[i])} r={point.outside ? 5.5 : 4.5} />
        ))}
        <text x={LEFT} y={H - 5}>{shortTime(points[0].time).split(',')[0]}</text>
        {points.length > 1 && (
          <text x={W - RIGHT} y={H - 5} textAnchor="end">{shortTime(points.at(-1).time).split(',')[0]}</text>
        )}
      </svg>
    </section>
  );
}
