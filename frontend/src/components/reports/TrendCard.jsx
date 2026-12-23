import {
  Area, Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { LineChart as LineChartIcon } from 'lucide-react';
import { UNITS } from '../../utils/trends';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** One chart described like the ones in utils/pdfCharts.js, with a tooltip. */
export const TrendChart = ({ chart, height = 240 }) => {
  const { type, series, points, stacked, area, percent, money } = chart;
  const format = (value) => {
    if (percent) return `${value}%`;
    return `${money ? '৳' : ''}${Number(value).toLocaleString()}`;
  };
  const showDots = points.length <= 31;
  // A few payments in a long period would be hairlines at true width.
  const used = points.filter((point) => series.some(({ key }) => point[key] > 0)).length;
  const barSize = points.length > 100 && used <= 60 ? 4 : undefined;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={points} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="#e7e7e7" />
        <XAxis
          dataKey="tick"
          minTickGap={24}
          interval={chart.categories ? 0 : 'preserveStartEnd'}
          tick={{ fontSize: 12, fill: '#666666' }}
          stroke="#c2c2c2"
          tickLine={false}
        />
        <YAxis
          domain={percent ? [0, 100] : undefined}
          allowDecimals={false}
          tickFormatter={(value) => (percent ? `${value}%` : compact.format(value))}
          tick={{ fontSize: 12, fill: '#666666' }}
          axisLine={false}
          tickLine={false}
          width={52}
        />
        <Tooltip
          formatter={format}
          labelFormatter={(label, payload) => payload?.[0]?.payload.label ?? label}
        />
        {series.length > 1 && <Legend itemSorter={null} />}
        {series.map(({ key, name, color }) => {
          if (type === 'column') {
            return (
              <Bar
                key={key}
                dataKey={key}
                name={name}
                fill={color}
                stackId={stacked ? 'stack' : undefined}
                barSize={barSize}
                maxBarSize={24}
                radius={stacked ? 0 : [3, 3, 0, 0]}
                isAnimationActive={false}
              />
            );
          }
          const Shape = area ? Area : Line;
          return (
            <Shape
              key={key}
              dataKey={key}
              name={name}
              type="linear"
              stroke={color}
              strokeWidth={2}
              {...(area && { fill: color, fillOpacity: 0.1 })}
              dot={showDots ? { r: 4, fill: color, fillOpacity: 1, stroke: '#ffffff', strokeWidth: 2 } : false}
              activeDot={{ r: 5 }}
              connectNulls
              isAnimationActive={false}
            />
          );
        })}
      </ComposedChart>
    </ResponsiveContainer>
  );
};

/** Labelled horizontal bars, for a 'bars' chart. */
export const BarList = ({ chart }) => {
  const highest = Math.max(...chart.rows.map((row) => row.value), 1);
  return (
    <ul className="space-y-3">
      {chart.rows.map(({ label, value, text }) => (
        <li key={label} className="grid grid-cols-[1fr_auto] sm:grid-cols-[9rem_1fr_11rem] items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-gray-700 sm:text-right">{label}</span>
          <span
            className="h-4 rounded-r order-last col-span-2 sm:order-none sm:col-span-1"
            style={{ width: `${(value / highest) * 100}%`, minWidth: 2, backgroundColor: chart.color }}
          />
          <span className="text-gray-900 tabular-nums">{text.replace('Tk ', '৳')}</span>
        </li>
      ))}
    </ul>
  );
};

/** A card of charts over time with a Daily / Weekly / Monthly switch. */
const TrendCard = ({ title, subtitle, charts, unit, onUnitChange, emptyText }) => {
  const hasData = charts.some(({ chart }) => chart.points.length > 0);

  return (
    <section className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <LineChartIcon className="w-5 h-5 text-blue-600" />
            {title}
          </h3>
          {subtitle && <p className="text-sm text-gray-600 mt-1">{subtitle}</p>}
        </div>
        <div className="flex gap-1 p-1 bg-gray-100 rounded-lg">
          {UNITS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => onUnitChange(value)}
              aria-pressed={unit === value}
              className={`px-3 py-1 text-sm rounded-md ${
                unit === value ? 'bg-white text-gray-900 shadow-sm font-medium' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {hasData ? (
        <div className="space-y-6">
          {charts.map(({ title: chartTitle, chart }) => (
            <div key={chartTitle} className="min-w-0">
              <h4 className="text-sm font-medium text-gray-700 mb-2">{chartTitle}</h4>
              <TrendChart chart={chart} />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-gray-500 text-center py-10">{emptyText}</p>
      )}
    </section>
  );
};

export default TrendCard;
