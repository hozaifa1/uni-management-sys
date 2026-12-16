// Charts drawn straight into a jsPDF page as sharp, printable shapes.
// All sizes are in millimetres.

const INK = '#191919';
const MUTED = '#666666';
const GRID = '#e7e7e7';
const AXIS = '#c2c2c2';

const AXIS_WIDTH = 14;
const LABEL_HEIGHT = 6;

const compact = (value) =>
  new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

/** Round axis steps covering 0 to `max`. */
const axisTicks = (max) => {
  if (!(max > 0)) return [0, 1];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough);
  const whole = Math.max(step, Number.isInteger(max) ? 1 : 0);
  return Array.from({ length: Math.ceil(max / whole) + 1 }, (_, index) => index * whole);
};

const text = (doc, value, x, y, { size = 7, color = MUTED, bold = false, ...options } = {}) => {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(color);
  doc.text(String(value), x, y, options);
};

const legend = (doc, series, x, y) => {
  let left = x;
  series.forEach(({ name, color }) => {
    doc.setFillColor(color);
    doc.roundedRect(left, y - 2.2, 2.6, 2.6, 0.5, 0.5, 'F');
    text(doc, name, left + 3.8, y);
    left += 3.8 + doc.getTextWidth(name) + 6;
  });
};

/** A column, rounded at the top when there is room for it. */
const column = (doc, x, y, width, height, isTop) => {
  const radius = Math.min(0.8, width / 2, height);
  if (width < 1.5 || !isTop) {
    doc.rect(x, y, width, height, 'F');
    return;
  }
  doc.roundedRect(x, y, width, height, radius, radius, 'F');
  if (height > radius) doc.rect(x, y + radius, width, height - radius, 'F');
};

/**
 * Columns or lines over dates or categories.
 * chart: { type: 'column' | 'line', series: [{ key, name, color }], points,
 *          stacked, area, percent }
 */
const plot = (doc, chart, box) => {
  const { type, series, points, stacked, area } = chart;
  const format = chart.percent ? (value) => `${value}%` : compact;
  const top = box.y + (series.length > 1 ? 7 : 3);
  const bottom = box.y + box.height - LABEL_HEIGHT;
  const left = box.x + AXIS_WIDTH;
  // Lines leave room on the right for the value they end at.
  const width = box.width - AXIS_WIDTH - (type === 'line' ? 11 : 0);

  if (series.length > 1) legend(doc, series, left, box.y + 2);

  const totals = points.map((point) => {
    const values = series.map(({ key }) => point[key] ?? 0);
    return stacked ? values.reduce((sum, value) => sum + value, 0) : Math.max(...values);
  });
  const ticks = chart.percent ? [0, 25, 50, 75, 100] : axisTicks(Math.max(0, ...totals));
  const highest = ticks[ticks.length - 1];
  const yOf = (value) => bottom - (value / highest) * (bottom - top);

  doc.setLineWidth(0.15);
  ticks.forEach((tick) => {
    doc.setDrawColor(tick === 0 ? AXIS : GRID);
    doc.line(left, yOf(tick), left + width, yOf(tick));
    text(doc, format(tick), left - 2, yOf(tick) + 0.9, { align: 'right' });
  });

  const slot = width / points.length;
  const centre = (index) => left + slot * (index + 0.5);

  if (type === 'column') {
    const groups = stacked ? 1 : series.length;
    // A few payments in a long period would be hairlines at true width.
    const used = totals.filter((total) => total > 0).length;
    const band = Math.max(used <= 60 ? 1 : 0.35, Math.min(slot * 0.75, 12 * groups));
    const bar = band / groups;
    points.forEach((point, index) => {
      let base = bottom;
      series.forEach(({ key, color }, place) => {
        const value = point[key] ?? 0;
        if (value <= 0) return;
        const height = bottom - yOf(value);
        const x = centre(index) - band / 2 + (stacked ? 0 : place * bar);
        doc.setFillColor(color);
        const isTop = !stacked || series.slice(place + 1).every((other) => !(point[other.key] > 0));
        column(doc, x, base - height, Math.max(0.35, bar - (groups > 1 ? 0.5 : 0)), height, isTop);
        if (stacked) base -= height;
      });
      if (series.length === 1 && points.length <= 12 && totals[index] > 0) {
        text(doc, format(totals[index]), centre(index), yOf(totals[index]) - 1.2, {
          align: 'center',
          color: INK,
        });
      }
    });
  } else {
    const ends = [];
    series.forEach(({ key, color }) => {
      const dots = points
        .map((point, index) => ({ x: centre(index), value: point[key] }))
        .filter(({ value }) => value !== null && value !== undefined)
        .map((dot) => ({ ...dot, y: yOf(dot.value) }));
      if (dots.length === 0) return;

      const steps = dots.slice(1).map((dot, index) => [dot.x - dots[index].x, dot.y - dots[index].y]);
      const last = dots[dots.length - 1];
      if (area && dots.length > 1) {
        doc.saveGraphicsState();
        doc.setGState(doc.GState({ opacity: 0.12 }));
        doc.setFillColor(color);
        doc.lines(
          [[0, dots[0].y - bottom], ...steps, [0, bottom - last.y]],
          dots[0].x, bottom, [1, 1], 'F', true
        );
        doc.restoreGraphicsState();
      }
      doc.setDrawColor(color);
      doc.setLineWidth(0.5);
      doc.setLineJoin('round');
      if (steps.length) doc.lines(steps, dots[0].x, dots[0].y, [1, 1], 'S');

      doc.setFillColor(color);
      (dots.length <= 31 ? dots : [last]).forEach((dot) => doc.circle(dot.x, dot.y, 0.8, 'F'));
      ends.push(last);
    });

    // Keep the labels apart when lines end close together.
    let free = -Infinity;
    ends.sort((a, b) => a.y - b.y).forEach((end) => {
      const y = Math.max(end.y + 0.9, free);
      text(doc, format(end.value), end.x + 2, y, { color: INK, bold: true });
      free = y + 3;
    });
  }

  const widest = chart.categories ? slot : 20;
  const every = Math.ceil(widest / slot);
  points.forEach((point, index) => {
    if (index % every !== 0) return;
    text(doc, point.tick, centre(index), bottom + 4, { align: 'center' });
  });
};

/** Labelled horizontal bars. chart: { rows: [{ label, value, text }], color, max } */
const ROW_HEIGHT = 7;

const bars = (doc, { rows, color, max }, box) => {
  const labelWidth = 42;
  const valueWidth = 44;
  const highest = max ?? Math.max(...rows.map((row) => row.value), 1);
  const room = box.width - labelWidth - valueWidth;
  rows.forEach((row, index) => {
    const middle = box.y + ROW_HEIGHT * (index + 0.5);
    const length = Math.max(0.5, (row.value / highest) * room);
    text(doc, row.label, box.x + labelWidth - 3, middle + 1, { align: 'right', size: 8, color: INK });
    doc.setFillColor(color);
    doc.roundedRect(box.x + labelWidth, middle - 1.9, length, 3.8, 0.6, 0.6, 'F');
    text(doc, row.text, box.x + labelWidth + length + 2, middle + 1, { size: 8 });
  });
};

export const chartHeight = (chart) =>
  chart.type === 'bars' ? chart.rows.length * ROW_HEIGHT : 56;

export const drawChart = (doc, chart, box) =>
  (chart.type === 'bars' ? bars : plot)(doc, chart, { ...box, height: chartHeight(chart) });
