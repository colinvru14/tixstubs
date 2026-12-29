import { useEffect, useRef, useState } from 'react';
import { money } from './money';

export interface PriceLine {
  id: string;
  /** What the line is: "StubHub, before fees". */
  label: string;
  points: { day: string; price: number }[];
}
export interface PriceDot {
  id: number;
  day: string;
  price: number;
  label: string;
}

const HEIGHT = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 52 };
const DAY = 86400000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const short = (day: string) => new Date(at(day)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Three or so round numbers across the prices. */
function ticks(low: number, high: number): number[] {
  const rough = Math.max(high - low, 1) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough) ?? rough;
  const out: number[] = [];
  for (let v = Math.max(0, Math.floor(low / step) * step); v < high + step; v += step) out.push(Number(v.toFixed(2)));
  return out;
}

/** What tickets cost each day: a line for each seller, and a dot for each price someone added. All in one currency. */
export function PriceChart({ lines, dots, currency }: { lines: PriceLine[]; dots: PriceDot[]; currency: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [day, setDay] = useState<string | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = new ResizeObserver(() => setWidth(Math.max(240, el.clientWidth)));
    measure.observe(el);
    return () => measure.disconnect();
  }, []);

  const days = Array.from(new Set([...lines.flatMap((l) => l.points.map((p) => p.day)), ...dots.map((d) => d.day)])).sort();
  const prices = [...lines.flatMap((l) => l.points.map((p) => p.price)), ...dots.map((d) => d.price)];
  const marks = ticks(Math.min(...prices), Math.max(...prices));
  const [bottom, top] = [marks[0], marks[marks.length - 1]];
  const [first, last] = [at(days[0]), at(days[days.length - 1])];
  const x = (d: string) => PAD.left + (last === first ? 0.5 : (at(d) - first) / (last - first)) * (width - PAD.left - PAD.right);
  const y = (price: number) => PAD.top + (1 - (price - bottom) / (top - bottom || 1)) * (HEIGHT - PAD.top - PAD.bottom);

  const nearest = (clientX: number) => {
    const left = box.current?.getBoundingClientRect().left ?? 0;
    setDay(days.reduce((best, d) => (Math.abs(x(d) - (clientX - left)) < Math.abs(x(best) - (clientX - left)) ? d : best), days[0]));
  };
  const step = (by: number) => setDay(days[Math.min(days.length - 1, Math.max(0, (day ? days.indexOf(day) : days.length) + by))]);
  const shown = day
    ? [
        ...lines.flatMap((l) => l.points.filter((p) => p.day === day).map((p) => ({ key: l.id, price: p.price, label: l.label, dot: false }))),
        ...dots.filter((d) => d.day === day).map((d) => ({ key: String(d.id), price: d.price, label: d.label, dot: true })),
      ]
    : [];
  // a gap in the record is a gap in the line
  const path = (points: PriceLine['points']) =>
    points.map((p, i) => `${i === 0 || at(p.day) - at(points[i - 1].day) > 3 * DAY ? 'M' : 'L'}${x(p.day).toFixed(1)} ${y(p.price).toFixed(1)}`).join(' ');

  return (
    <div className="price-chart" ref={box}>
      <svg
        width={width} height={HEIGHT} role="img" tabIndex={0}
        aria-label={`Ticket prices from ${short(days[0])} to ${short(days[days.length - 1])}, between ${money(Math.min(...prices), currency)} and ${money(Math.max(...prices), currency)}. Use the arrow keys to go through the days.`}
        onPointerMove={(e) => nearest(e.clientX)} onPointerDown={(e) => nearest(e.clientX)} onPointerLeave={(e) => e.pointerType === 'mouse' && setDay(null)}
        onBlur={() => setDay(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          step(e.key === 'ArrowLeft' ? -1 : 1);
        }}
      >
        {marks.map((v) => (
          <g key={v}>
            <line className="price-grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
            <text className="price-axis" x={PAD.left - 10} y={y(v) + 4} textAnchor="end">{money(v, currency).replace(` ${currency}`, '')}</text>
          </g>
        ))}
        <text className="price-axis" x={x(days[0])} y={HEIGHT - 6} textAnchor={days.length > 1 ? 'start' : 'middle'}>{short(days[0])}</text>
        {days.length > 1 && <text className="price-axis" x={x(days[days.length - 1])} y={HEIGHT - 6} textAnchor="end">{short(days[days.length - 1])}</text>}
        {day && <line className="price-cross" x1={x(day)} x2={x(day)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        {lines.map((l) => {
          const end = l.points[l.points.length - 1];
          const on = l.points.find((p) => p.day === day);
          return (
            <g key={l.id}>
              <path className="price-line" d={path(l.points)} />
              {end && <circle className="price-end" cx={x(end.day)} cy={y(end.price)} r={4.5} />}
              {on && <circle className="price-end" cx={x(on.day)} cy={y(on.price)} r={4.5} />}
            </g>
          );
        })}
        {dots.map((d) => <circle key={d.id} className="price-dot" cx={x(d.day)} cy={y(d.price)} r={d.day === day ? 6.5 : 5} />)}
      </svg>
      {day && shown.length > 0 && (
        <div className="price-tip" role="status" style={x(day) > width / 2 ? { right: width - x(day) + 12 } : { left: x(day) + 12 }}>
          <small>{short(day)}</small>
          {shown.slice(0, 5).map((s) => <span key={s.key}><i className={s.dot ? 'dot' : ''} /><strong>{money(s.price, currency)}</strong> {s.label}</span>)}
          {shown.length > 5 && <small>and {shown.length - 5} more</small>}
        </div>
      )}
    </div>
  );
}
