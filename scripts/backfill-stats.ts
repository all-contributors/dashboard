// One-time backfill of app stats from the Stats workflow's Actions logs.
//
// The Stats workflow has been failing at its Logflare step, so the counts
// only live in the Actions logs, which GitHub deletes after ~90 days. This
// script downloads every log that still exists, keeps a raw copy, and
// writes two CSV files:
//
//   data/usage.csv         one row per run
//   data/top-accounts.csv  ten rows per run, one per ranked account
//
// Usage (needs the `gh` CLI, logged in with read access to the app repo):
//
//   node scripts/backfill-stats.ts
//
// Re-running is safe. Logs already saved in raw-logs/ are not
// downloaded again, so older data survives after they expire on GitHub.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'all-contributors/app';
const WORKFLOW = 'stats.yml';
const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(rootDir, 'data');
const logDir = join(rootDir, 'raw-logs');
mkdirSync(outDir, { recursive: true });
mkdirSync(logDir, { recursive: true });

function gh(args: string[]) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

// Fetch a run's log, using the saved copy when there is one.
// Returns null when GitHub has already expired the log (HTTP 410).
function getLog(runId: number) {
  const file = join(logDir, `${String(runId)}.log`);
  if (existsSync(file)) return readFileSync(file, 'utf8');
  try {
    const log = gh(['run', 'view', String(runId), '--log', '-R', REPO]);
    writeFileSync(file, log);
    return log;
  } catch (error) {
    const message =
      error instanceof Error && 'stderr' in error ? String(error.stderr) : String(error);
    if (message.includes('410')) return null;
    throw error;
  }
}

// Each log line is "job<TAB>step<TAB>timestamp text". Continuation lines
// (like the Logflare metadata JSON) have no timestamp.
const linePattern = /^[^\t]*\t[^\t]*\t(?:(\d{4}-\d{2}-\d{2})T\S+ )?(.*)$/;
// eslint-disable-next-line no-control-regex -- matches ANSI color codes
const ansiPattern = /\x1b\[[0-9;]*m/g;

interface Account {
  id: number;
  login: string;
  stars: number;
}

interface RunStats {
  date?: string;
  installations?: number;
  repositories?: number;
  suspended?: number;
  top?: Account[];
}

function parseLog(log: string) {
  const result: RunStats = {};
  for (const raw of log.split('\n')) {
    const match = linePattern.exec(raw.replace(ansiPattern, ''));
    if (!match) continue;
    const [, date, text] = match;

    let m;
    if ((m = /^installations: (\d+)$/.exec(text))) {
      result.installations = Number(m[1]);
      result.date = date;
    } else if ((m = /^\s*message: stats: (\d+) \/ (\d+)$/.exec(text))) {
      result.repositories = Number(m[2]);
    } else if ((m = /"num_suspended_installations": (\d+)/.exec(text))) {
      result.suspended = Number(m[1]);
    } else if ((m = /^most popular repositories: (\[.*\])$/.exec(text))) {
      result.top = JSON.parse(m[1]) as Account[];
    }
  }
  return result;
}

type Cell = string | number | undefined;

function csvValue(value: Cell) {
  if (value === undefined) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(header: string[], rows: Cell[][]) {
  const lines = [header.join(',')];
  for (const row of rows) lines.push(row.map(csvValue).join(','));
  return `${lines.join('\n')}\n`;
}

interface Run {
  createdAt: string;
  databaseId: number;
  status: string;
}

const allRuns = JSON.parse(
  gh([
    'run',
    'list',
    '-R',
    REPO,
    '--workflow',
    WORKFLOW,
    '--limit',
    '1000',
    '--json',
    'databaseId,createdAt,status',
  ]),
) as Run[];
const runs = allRuns.filter((run) => run.status === 'completed');

console.log(`${String(runs.length)} completed runs on record`);

// Every row starts with a date, a run ID and a number, which the sort uses.
type Row = [date: string, runId: number, count: number, ...rest: Cell[]];

const usageRows: Row[] = [];
const topRows: Row[] = [];
let expired = 0;
let incomplete = 0;

for (const run of runs) {
  const log = getLog(run.databaseId);
  if (log === null) {
    expired++;
    continue;
  }

  const stats = parseLog(log);
  if (stats.installations === undefined) {
    // The run stopped before the stats step finished (timeout, cancel).
    incomplete++;
    console.warn(`run ${String(run.databaseId)}: no stats in log`);
    continue;
  }

  const date = stats.date ?? run.createdAt.slice(0, 10);
  const active = stats.suspended === undefined ? undefined : stats.installations - stats.suspended;

  usageRows.push([
    date,
    run.databaseId,
    stats.installations,
    stats.suspended,
    active,
    stats.repositories,
  ]);

  (stats.top ?? []).forEach((account, index) => {
    topRows.push([date, run.databaseId, index + 1, account.id, account.login, account.stars]);
  });
}

// Oldest first, so new rows can simply be appended later.
function byDateThenRun(a: Row, b: Row) {
  return a[0].localeCompare(b[0]) || a[1] - b[1] || a[2] - b[2];
}
usageRows.sort(byDateThenRun);
topRows.sort(byDateThenRun);

writeFileSync(
  join(outDir, 'usage.csv'),
  toCsv(
    [
      'date',
      'run_id',
      'installations',
      'suspended_installations',
      'active_installations',
      'repositories',
    ],
    usageRows,
  ),
);
writeFileSync(
  join(outDir, 'top-accounts.csv'),
  toCsv(['date', 'run_id', 'rank', 'installation_id', 'login', 'stars'], topRows),
);

console.log(
  `wrote ${String(usageRows.length)} usage rows and ${String(topRows.length)} top-account ` +
    `rows (${String(expired)} logs expired, ${String(incomplete)} runs without stats)`,
);
