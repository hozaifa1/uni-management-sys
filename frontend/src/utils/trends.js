// Turns dated rows into chart points, one per day, week or month.

export const UNITS = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];

// Chart colors, told apart by readers with color blindness.
export const CHART_COLORS = { blue: '#257de0', orange: '#f47230', aqua: '#00b894' };

// Every grade the server gives, best first.
export const GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D', 'F'];

const DAY = 24 * 60 * 60 * 1000;

// A mistyped year in the data could ask for centuries of empty days.
const MAX_POINTS = 4000;

const parse = (text) => new Date(`${text}T00:00:00Z`);
const toKey = (date) => date.toISOString().slice(0, 10);

const startOf = (date, unit) => {
  if (unit === 'week') return new Date(date - ((date.getUTCDay() + 6) % 7) * DAY);
  if (unit === 'month') return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  return date;
};

const next = (date, unit) =>
  unit === 'month'
    ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1))
    : new Date(date.getTime() + (unit === 'week' ? 7 : 1) * DAY);

const format = (date, options) =>
  date.toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });

const labels = (date, unit) => {
  if (unit === 'month') {
    const text = format(date, { month: 'short', year: 'numeric' });
    return { label: text, tick: text };
  }
  const label = format(date, { day: '2-digit', month: 'short', year: 'numeric' });
  return {
    label: unit === 'week' ? `Week of ${label}` : label,
    tick: format(date, { day: 'numeric', month: 'short', year: '2-digit' }),
  };
};

/**
 * Add up `fields` of `rows` (each with a `date`) per unit, oldest first.
 * Periods without rows are included as zeros, so the time axis stays even;
 * `fill: false` leaves them out.
 */
export const groupByDate = (rows, fields, unit = 'day', { fill = true } = {}) => {
  const groups = new Map();
  rows.forEach((row) => {
    const key = toKey(startOf(parse(row.date), unit));
    const group = groups.get(key) || Object.fromEntries(fields.map((field) => [field, 0]));
    fields.forEach((field) => {
      group[field] += Number(row[field] || 0);
    });
    groups.set(key, group);
  });

  const used = [...groups.keys()].sort();
  let keys = used;
  if (fill && used.length > 1) {
    const last = parse(used[used.length - 1]);
    const all = [];
    for (let date = parse(used[0]); date <= last && all.length <= MAX_POINTS; date = next(date, unit)) {
      all.push(toKey(date));
    }
    if (all.length <= MAX_POINTS) keys = all;
  }

  const empty = Object.fromEntries(fields.map((field) => [field, 0]));
  return keys.map((key) => ({ key, ...labels(parse(key), unit), ...empty, ...groups.get(key) }));
};

/** Add a running total of `field` to each point, as `name`. */
export const withRunningTotal = (points, field, name) => {
  let total = 0;
  return points.map((point) => {
    total += point[field];
    return { ...point, [name]: total };
  });
};

export const percent = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : null);

const round = (value) => Math.round(value * 10) / 10;

/** Amounts per period and their running total, as two charts. */
export const moneyTrends = (rows, unit, { field, amountTitle, totalTitle, color = CHART_COLORS.blue }) => {
  const points = withRunningTotal(groupByDate(rows, [field], unit), field, 'runningTotal');
  return [
    {
      title: amountTitle,
      chart: { type: 'column', money: true, points, series: [{ key: field, name: 'Amount', color }] },
    },
    {
      title: totalTitle,
      chart: {
        type: 'line',
        area: true,
        money: true,
        points,
        series: [{ key: 'runningTotal', name: 'Running total', color }],
      },
    },
  ];
};

/**
 * Marks and pass rate by exam date; for one student, each mark and the
 * average so far. Rows hold `count` results: the sum of their percentage
 * `marks`, and how many `passed` and `failed`.
 */
export const resultTrends = (rows, unit, isStudent = false) => {
  let marksSoFar = 0;
  let countSoFar = 0;
  const points = groupByDate(rows, ['marks', 'count', 'passed', 'failed'], unit, { fill: false }).map(
    (point) => {
      marksSoFar += point.marks;
      countSoFar += point.count;
      return {
        ...point,
        average: round(point.marks / point.count),
        passRate: round((point.passed / point.count) * 100),
        averageSoFar: round(marksSoFar / countSoFar),
      };
    }
  );
  const second = isStudent
    ? { key: 'averageSoFar', name: 'Average so far', color: CHART_COLORS.orange }
    : { key: 'passRate', name: 'Pass rate', color: CHART_COLORS.orange };

  const progress = {
    title: isStudent ? 'Marks by exam date' : 'Average mark and pass rate by exam date',
    chart: {
      type: 'line',
      percent: true,
      points,
      series: [
        { key: 'average', name: isStudent ? 'Mark' : 'Average mark', color: CHART_COLORS.blue },
        second,
      ],
    },
  };
  if (isStudent) return [progress];
  return [
    progress,
    {
      title: 'Results passed and failed by exam date',
      chart: {
        type: 'column',
        stacked: true,
        points,
        series: [
          { key: 'passed', name: 'Passed', color: CHART_COLORS.blue },
          { key: 'failed', name: 'Failed', color: CHART_COLORS.orange },
        ],
      },
    },
  ];
};

/** Columns per grade, from { 'A+': 3, ... } in order. */
export const gradeChart = (counts) => ({
  type: 'column',
  categories: true,
  points: Object.values(counts).some(Boolean)
    ? Object.entries(counts).map(([grade, count]) => ({ tick: grade, label: `Grade ${grade}`, count }))
    : [],
  series: [{ key: 'count', name: 'Results', color: CHART_COLORS.blue }],
});

/** Present and absent per period with the attendance rate (for a student, so far). */
export const attendanceTrends = (rows, unit, isStudent = false) => {
  let presentSoFar = 0;
  let totalSoFar = 0;
  const points = groupByDate(rows, ['present', 'absent'], unit).map((point) => {
    const total = point.present + point.absent;
    presentSoFar += point.present;
    totalSoFar += total;
    const rate = isStudent ? percent(presentSoFar, totalSoFar) : percent(point.present, total);
    return { ...point, rate: total ? rate : null };
  });
  return [
    {
      title: isStudent ? 'Attendance rate so far' : 'Attendance rate by date',
      chart: {
        type: 'line',
        percent: true,
        points,
        series: [{ key: 'rate', name: 'Attendance', color: CHART_COLORS.blue }],
      },
    },
    {
      title: 'Present and absent by date',
      chart: {
        type: 'column',
        stacked: true,
        points,
        series: [
          { key: 'present', name: 'Present', color: CHART_COLORS.blue },
          { key: 'absent', name: 'Absent', color: CHART_COLORS.orange },
        ],
      },
    },
  ];
};

const MAX_BARS = 10;

/**
 * Horizontal bars comparing groups of rows, largest first. Without `amountOf`
 * the rows are counted. `order` fixes the sequence, for example of semesters.
 */
export const compareBars = (rows, labelOf, { amountOf, order, color = CHART_COLORS.blue } = {}) => {
  const totals = new Map();
  rows.forEach((row) => {
    const label = labelOf(row) || 'Not set';
    totals.set(label, (totals.get(label) || 0) + (amountOf ? Number(amountOf(row) || 0) : 1));
  });
  let groups = [...totals].map(([label, value]) => ({ label: String(label), value }));
  if (order) {
    const place = ({ label }) => (order.includes(label) ? order.indexOf(label) : order.length);
    groups.sort((a, b) => place(a) - place(b));
  } else {
    groups.sort((a, b) => b.value - a.value);
  }
  if (groups.length > MAX_BARS && !order) {
    const rest = groups.slice(MAX_BARS - 1);
    groups = [
      ...groups.slice(0, MAX_BARS - 1),
      { label: `${rest.length} others`, value: rest.reduce((sum, group) => sum + group.value, 0) },
    ];
  }
  const whole = groups.reduce((sum, group) => sum + group.value, 0);
  return {
    type: 'bars',
    color,
    rows: groups.map(({ label, value }) => ({
      label,
      value,
      text: `${amountOf ? 'Tk ' : ''}${value.toLocaleString()} (${percent(value, whole) ?? 0}%)`,
    })),
  };
};
