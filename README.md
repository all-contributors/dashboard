# All Contributors dashboard

This repository tracks how widely the [All Contributors app][app] is
installed and used across GitHub. Scheduled workflows save the numbers as
CSV files, and a static page charts them.

See the published dashboard: <https://all-contributors.github.io/dashboard/>

## Run the dashboard locally

You need Node.js 26 or newer and [pnpm](https://pnpm.io/installation). You
don't need any keys, because the data is already in the repository.

```sh
git clone https://github.com/all-contributors/dashboard.git
cd dashboard
pnpm install
pnpm dashboard
```

Then open <http://localhost:3000/>. To change the page or run the data
scripts, see [DEVELOPMENT.md](DEVELOPMENT.md).

## How the data are collected and published

| Workflow                                                   | When it runs         | What it does                                                                  |
| ---------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------- |
| [Collect stats](.github/workflows/collect_stats.yml)       | Mondays, 8:00 UTC    | Logs in as the All Contributors app and counts installations, repos and stars |
| [Collect activity](.github/workflows/collect_activity.yml) | Saturdays, 8:00 UTC  | Counts the pull requests the bot opened, using GitHub's public search         |
| [Deploy dashboard](.github/workflows/deploy_dashboard.yml) | Every push to `main` | Publishes [`website/`](website/) and the CSV files to GitHub Pages            |

Both collection workflows commit their CSV files to `main`, which also
publishes the new numbers. They push as a second GitHub App, `a-c-slater`,
because branch protection blocks direct pushes.

You can also start any of these workflows by hand from the Actions tab.

## What the data represent

The data are stored in CSV files within the [`data/`](data/) directory, sorted oldest first. Each one is
updated weekly.

| File                 | What it tracks                       | Updated by              |
| -------------------- | ------------------------------------ | ----------------------- |
| `usage.csv`          | Installations and repositories       | `pnpm collect`          |
| `top-accounts.csv`   | The ten accounts with the most stars | `pnpm collect`          |
| `bot-prs-weekly.csv` | Pull requests the bot opened         | `pnpm collect:activity` |

The first two show the bot's reach: where it's installed. The third
shows how often people actually use it.

### `usage.csv`

One row per stats run. Running it twice on the same UTC day replaces that
day's row.

| Column                    | What it means                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `date`                    | Day the stats were collected (UTC)                                                   |
| `run_id`                  | The workflow run the numbers came from, or `local` if someone ran the script by hand |
| `installations`           | Accounts that installed the bot, suspended included                                  |
| `suspended_installations` | Installations that are suspended                                                     |
| `active_installations`    | `installations` minus `suspended_installations`                                      |
| `repositories`            | Repos across active installations, private included                                  |

### `top-accounts.csv`

Ten rows per stats run: the ten accounts whose installations have the
most stars.

| Column            | What it means                                                                        |
| ----------------- | ------------------------------------------------------------------------------------ |
| `date`            | Day the stats were collected (UTC)                                                   |
| `run_id`          | The workflow run the numbers came from, or `local` if someone ran the script by hand |
| `rank`            | 1 to 10                                                                              |
| `installation_id` | The installation's ID (not the account's ID)                                         |
| `login`           | The user or organization name                                                        |
| `stars`           | Total stars of the public repos the bot can access                                   |

### `bot-prs-weekly.csv`

One row per week, from the bot's first pull request in January 2019 to
now. Each count comes from a GitHub search for
`is:pr author:app/allcontributors` limited to that week.

| Column       | What it means                                                   |
| ------------ | --------------------------------------------------------------- |
| `week_start` | The Monday the week starts on (UTC). Weeks run Monday to Sunday |
| `prs_opened` | Pull requests the bot opened that week, in public repos         |

The dashboard groups these weeks into months, by the month each week
starts in.

### Reading the numbers

- **Stars only count repos the bot can see.** If an account installed
  the bot on three of its repos, only those three count, not everything
  the account owns. Private repos never add stars.
- **Repositories do include private repos.** So `repositories` and
  `stars` aren't measuring the same set.
- **Suspended installations are counted but not explored.** Their repos
  and stars aren't fetched.
- **Some installations show zero repos.** A handful of organizations use
  IP allow lists that block the stats requests. They're counted as
  installations, but add no repos or stars.
- **`run_id` points to different places over time.** Rows up to 2026-11-08
  are workflow runs in the `all-contributors/app` repo. Newer rows are runs
  in this repo.
- **There's a gap from 2026-11-09 to 2026-12-23.** The old stats workflow
  was removed, and the runs in this repo failed until 2026-12-24. GitHub
  doesn't keep past counts, so `usage.csv` and `top-accounts.csv` have no
  rows for those dates. `bot-prs-weekly.csv` has no gap.
- **Pull request counts are a close measure of use, not an exact one.**
  When someone asks the bot to add a contributor, it opens a pull
  request, or updates one that's already open. Updates aren't counted,
  and neither are private repos.
- **The last week is partial.** The newest row in `bot-prs-weekly.csv`
  is the current week, so its count grows until the week ends. Each run
  fetches the last two weeks again to fill them in.

## What's next

Get a fuller picture of use, including private repos, from the app's
webhook delivery counts.

## Where the older data came from

Until November 2026, a [daily workflow][stats] in the app repo collected
these numbers. Each run took about 3.5 hours, and the step that sent the
results to Logflare failed, so they were only ever printed to the logs. The
workflows in this repo replaced it.

A one-time script recovered **100 runs, from 2026-08-01 to 2026-11-08**,
from those logs. GitHub had already deleted the older ones. The script was
written with Claude Code. A few rows were checked by hand against the logs
and match, but the full output has not been verified.

## Credits

The counting logic is adapted from [`gr2m/app-stats-action`][action] by
Gregor Martynus, under the ISC license. The full license notice is in
[`LICENSE`](LICENSE).

[app]: https://github.com/all-contributors/app
[stats]: https://github.com/all-contributors/app/blob/3a96d14ec0cdeb04d7eb4191e992cb7c140e3020/.github/workflows/stats.yml
[action]: https://github.com/gr2m/app-stats-action
