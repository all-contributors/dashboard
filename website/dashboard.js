import * as Plot from 'https://cdn.jsdelivr.net/npm/@observablehq/plot@0.6/+esm';
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7/+esm';

// usage.csv: one row per stats run, oldest first
const usage = await d3.csv('data/usage.csv', d3.autoType);

const formatDate = d3.utcFormat('%b %-d, %Y');
const formatCount = d3.format(',');

/**
 * Build a y domain about 500 wide, centered on the data.
 *
 * This keeps the y axis from zooming in on tiny day-to-day changes.
 * The ends round to the nearest 100, and the range grows past 500
 * if the data spreads wider than that.
 *
 * @param {object[]} data - Rows from usage.csv.
 * @returns {number[]} The [low, high] y domain, such as [8600, 9100].
 */
function roundedDomain(data) {
  const [min, max] = d3.extent(data, (d) => d.active_installations);
  const middle = (min + max) / 2;
  const low = Math.floor(Math.min(min, middle - 250) / 100) * 100;
  const high = Math.max(low + 500, Math.ceil(max / 100) * 100);
  return [low, high];
}

/**
 * Draw the active installations line chart.
 *
 * @param {object[]} data - Rows from usage.csv.
 * @param {number} width - Chart width in pixels.
 * @returns {SVGElement} The rendered chart.
 */
function installationsChart(data, width) {
  const [low, high] = roundedDomain(data);
  return Plot.plot({
    width,
    height: 360,
    marginLeft: 64,
    x: { type: 'utc', label: null },
    y: {
      grid: true,
      label: 'Active installations',
      tickFormat: formatCount,
      domain: [low, high],
      ticks: d3.range(low, high + 1, 100),
    },
    style: { color: 'var(--text-secondary)', fontSize: '14px' },
    marks: [
      Plot.lineY(data, {
        x: 'date',
        y: 'active_installations',
        stroke: 'var(--series-1)',
        strokeWidth: 4,
        curve: 'linear',
      }),
      Plot.ruleX(data, Plot.pointerX({ x: 'date', stroke: 'var(--grid)' })),
      Plot.dot(
        data,
        Plot.pointerX({
          x: 'date',
          y: 'active_installations',
          r: 4,
          fill: 'var(--series-1)',
          stroke: 'var(--surface-1)',
          strokeWidth: 2,
        }),
      ),
      Plot.tip(
        data,
        Plot.pointerX({
          x: 'date',
          y: 'active_installations',
          title: (d) =>
            `${formatDate(d.date)}\n${formatCount(d.active_installations)} active installations`,
        }),
      ),
    ],
  });
}

// Redraw only when the width changes, so the chart fits the page
const figure = document.getElementById('installations-chart');
let renderedWidth;
new ResizeObserver(() => {
  if (figure.clientWidth === renderedWidth) return;
  renderedWidth = figure.clientWidth;
  figure.replaceChildren(installationsChart(usage, renderedWidth));
}).observe(figure);

document.querySelector('#installations-table tbody').append(
  ...usage.toReversed().map((d) => {
    const row = document.createElement('tr');
    row.innerHTML = `<td>${formatDate(d.date)}</td><td>${formatCount(d.active_installations)}</td>`;
    return row;
  }),
);

// bot-prs-weekly.csv: one row per week (Monday start), oldest first.
// Only finished weeks are recorded. Weeks are summed into the month they
// start in, so the newest month is partial until a week starts in the next.
const weekly = await d3.csv('data/bot-prs-weekly.csv', d3.autoType);
const monthly = d3
  .rollups(
    weekly,
    (weeks) => d3.sum(weeks, (d) => d.prs_opened),
    (d) => d3.utcMonth.floor(d.week_start),
  )
  .map(([month, prs]) => ({ month, prs }))
  .sort((a, b) => a.month - b.month);
const lastWeek = weekly.at(-1)?.week_start;
const nextWeekMonth = lastWeek && d3.utcMonth.floor(d3.utcDay.offset(lastWeek, 7));
const partialMonth = monthly.find((d) => d.month.getTime() === nextWeekMonth?.getTime())?.month;

const formatMonth = d3.utcFormat('%B %Y');

function prsChart(data, width) {
  const isPartial = (d) => d.month === partialMonth;
  return Plot.plot({
    width,
    height: 360,
    marginLeft: 64,
    x: { type: 'utc', label: null },
    y: { grid: true, label: 'Pull requests per month', tickFormat: formatCount },
    style: { color: 'var(--text-secondary)', fontSize: '14px' },
    marks: [
      Plot.rectY(data, {
        x: 'month',
        y: 'prs',
        interval: 'month',
        fill: 'var(--series-1)',
        fillOpacity: (d) => (isPartial(d) ? 0.45 : 1),
        // 1px each side leaves a 2px gap between bars
        insetLeft: 1,
        insetRight: 1,
        ry2: 4,
      }),
      Plot.ruleY([0], { stroke: 'var(--grid)' }),
      Plot.tip(
        data,
        Plot.pointerX({
          x: (d) => d3.utcDay.offset(d.month, 15),
          y: 'prs',
          title: (d) =>
            `${formatMonth(d.month)}${isPartial(d) ? ' (so far)' : ''}\n` +
            `${formatCount(d.prs)} pull requests opened`,
        }),
      ),
    ],
  });
}

const prsFigure = document.getElementById('prs-chart');
let prsRenderedWidth;
new ResizeObserver(() => {
  if (prsFigure.clientWidth === prsRenderedWidth) return;
  prsRenderedWidth = prsFigure.clientWidth;
  prsFigure.replaceChildren(prsChart(monthly, prsRenderedWidth));
}).observe(prsFigure);

document.querySelector('#prs-table tbody').append(
  ...monthly.toReversed().map((d) => {
    const row = document.createElement('tr');
    row.innerHTML = `<td>${formatMonth(d.month)}${d.month === partialMonth ? ' (so far)' : ''}</td><td>${formatCount(d.prs)}</td>`;
    return row;
  }),
);

// repo-counts.csv lives in the import repo: one row per daily run, oldest first.
// Columns: date, search_total_count, repos_with_file.
const REPO_COUNTS_URL =
  'https://raw.githubusercontent.com/all-contributors/import/main/data/repo-counts.csv';

/**
 * Load the daily repo counts from the import repo.
 *
 * @returns {Promise<object[]>} Rows from repo-counts.csv, or an empty
 *   list if the file doesn't exist yet or can't be loaded.
 */
async function loadRepoCounts() {
  try {
    return await d3.csv(REPO_COUNTS_URL, d3.autoType);
  } catch {
    return [];
  }
}

/**
 * Draw the repositories-with-a-file line chart.
 *
 * @param {object[]} data - Rows from repo-counts.csv.
 * @param {number} width - Chart width in pixels.
 * @returns {SVGElement} The rendered chart.
 */
function repoCountsChart(data, width) {
  return Plot.plot({
    width,
    height: 360,
    marginLeft: 64,
    x: { type: 'utc', label: null },
    y: { grid: true, nice: true, label: 'Repositories with the file', tickFormat: formatCount },
    style: { color: 'var(--text-secondary)', fontSize: '14px' },
    marks: [
      Plot.lineY(data, {
        x: 'date',
        y: 'repos_with_file',
        stroke: 'var(--series-1)',
        strokeWidth: 4,
        curve: 'linear',
      }),
      // Dots keep the chart visible while there are only a few days of data
      Plot.dot(data, { x: 'date', y: 'repos_with_file', r: 3, fill: 'var(--series-1)' }),
      Plot.ruleX(data, Plot.pointerX({ x: 'date', stroke: 'var(--grid)' })),
      Plot.tip(
        data,
        Plot.pointerX({
          x: 'date',
          y: 'repos_with_file',
          title: (d) => `${formatDate(d.date)}\n${formatCount(d.repos_with_file)} repositories`,
        }),
      ),
    ],
  });
}

const repoCounts = await loadRepoCounts();
const repoCountsFigure = document.getElementById('repo-counts-chart');

if (repoCounts.length === 0) {
  repoCountsFigure.textContent =
    'No data yet. This chart fills in once the import repository starts saving daily counts.';
} else {
  let repoCountsRenderedWidth;
  new ResizeObserver(() => {
    if (repoCountsFigure.clientWidth === repoCountsRenderedWidth) return;
    repoCountsRenderedWidth = repoCountsFigure.clientWidth;
    repoCountsFigure.replaceChildren(repoCountsChart(repoCounts, repoCountsRenderedWidth));
  }).observe(repoCountsFigure);

  document.querySelector('#repo-counts-table tbody').append(
    ...repoCounts.toReversed().map((d) => {
      const row = document.createElement('tr');
      row.innerHTML = `<td>${formatDate(d.date)}</td><td>${formatCount(d.repos_with_file)}</td>`;
      return row;
    }),
  );
}
