# FearlessBench — Fearless Draft Coach & Scouting

A League of Legends **Hard Fearless Draft** board and opponent scouting report, built on real
2025–2026 professional match data from the official GRID event feeds.

Submission for **Cloud9 × JetBrains: Sky's The Limit Hackathon 2026** — Category 2
(*League of Legends: Macro Scouting & Draft Management*).

![Draft Board](docs/screenshots/draft-board.png)

## The problem

Hard Fearless Draft (used across LCK, LEC, LTA, LCS and Worlds since 2025) locks every champion
**picked** in an earlier game of a series for **both teams** for the rest of the series:

| Game | Champions locked by earlier picks |
|------|-----------------------------------|
| G1   | 0                                 |
| G2   | 10                                |
| G3   | 20                                |
| G4   | 30                                |
| G5   | 40 (+ 10 bans → up to 50 unavailable) |

Drafting therefore becomes **series-wide resource management**: which comfort picks can you afford
to burn in Game 1? Which player runs out of champions first if it goes to Game 5? Coaches need a
tool that tracks the ever-shrinking pool and knows each player's real champion pool. FearlessBench
is that tool.

## What it does

> **Bilingual UI:** defaults to Chinese (中文) with official 国服 champion names and LPL terminology;
> toggle to English with the button in the header (choice is remembered).

### 1. Draft Board (Fearless series tracker)

![Draft Board G2 — 10 champions locked](docs/screenshots/draft-board-g2-lockouts.png)

- Pick two teams and a format (Bo3 / Bo5) — or load one of three **real series presets** from the
  dataset (e.g. LYON vs Cloud9 Kia, LCS Split 3 2026 playoffs, 3–1).
- Every game is laid out in the **true draft order** from the data (2026 LCS/LEC pattern: red side
  acts first with the mirrored slot pattern), 10 bans + 10 picks.
- **Automatic Hard Fearless lockout**: once a champion is picked in G1, it is greyed out and
  disabled in G2 with the reason (`Fearless locked · picked G1`). The header always shows
  `X locked · Y used this game · Z of 155 available`.
- Each pick slot auto-matches the champion's role to the team's player and shows **comfort**
  (`comfort 14g · 57%` — games and win rate on that champion for that team).
- **Champion picker** with search, role filter, sorting (Recommended / Pick+ban / Picks / Win
  rate) and a player-familiarity-aware recommendation score.
- **Comfort picks panel** per team: each player's top champions as chips, struck through when
  locked — at a glance you see who is running out of options by G4/G5.
- Edit any slot (simulate a hypothetical draft by clearing a pick and choosing another champion);
  downstream games update the lockout pool instantly.

![Champion picker with Fearless-locked champions disabled](docs/screenshots/picker-fearless-locked.png)

### 2. Scouting Report

![Scouting Report](docs/screenshots/scouting-report.png)

- **Side win rates** (blue vs red) with direct labels and meters.
- **Head-to-head** record vs any opponent (series of results, win split, last meeting date).
- **Macro profile** from the event feeds: first blood, first tower, first drake, first voidgrubs,
  first baron rates and average game length.
- **Roster & champion pools**: per-player champion pool bars (games + win rate for this team) and
  **Fearless depth** (unique champions played).
- **Draft tendencies**: first-pick priorities, most banned, most picked.

## Data

Source: the official hackathon starter dataset
[`cloud9esports/stl-hackathon-2026-grid-starter`](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter)
(GRID event feeds for League of Legends + `meta/` CSVs).

- **1,697 valid games / 728 series** (2025-01-15 → 2026-10-13), 44 teams, 282 players, 155 champions
- **1,697 / 1,697 valid games have complete draft records** (10 bans + 10 picks each)
- Leagues: LCK, LEC, LTA North/South, LCS

### License compliance

The dataset (`LICENSE.md` in the starter repo) is proprietary and licensed **only for hackathon
use**. Raw data and copies of raw data are **never committed to this repository**:

- The dataset lives in `dataset/stl-hackathon-2026-grid-starter/` and is **git-ignored**, or can be
  placed anywhere and referenced with `STL_DATA_DIR`.
- The pipeline reads `.jsonl.zst` files in a streaming fashion; nothing is decompressed to disk.
- The only committed data product is `web/public/data/aggregates.json` — **aggregate statistics**
  (per-champion, per-player, per-team, head-to-head counts and rates) plus tiny demo excerpts of
  three real series drafts, which the dataset README explicitly permits ("Project code, charts,
  screenshots, and aggregate results may be committed", "small excerpts … reasonably necessary to
  demonstrate the Project").
- Attribution: GRID event feeds © GRID esports GmbH / Riot Games, Inc.; supplements, indexes,
  metadata and documentation © Cloud9 Esports, Inc.

## How it works

```
data-pipeline/build_aggregates.py   →  web/public/data/aggregates.json   →  web/ (React + TS)
```

**Pipeline (Python)** — `data-pipeline/build_aggregates.py`

- Reads `meta/games.csv`, `meta/rosters.csv`, `meta/characters.csv`, `lol/series.csv`.
- Streams all 728 LoL event feeds with `zstandard`; for each series picks the most complete final
  `seriesState` (full-state snapshots only, scoring candidates and rejecting `valid: false`
  sessions), then extracts per-game `draftActions` (ban/pick sequence, drafter, champion), game
  duration, first kill and `completedFirst` objectives.
- Filters to `session_valid == true` games and joins rosters for pick stats.
- Builds aggregate output (~640 KB): champions, players, teams (sides, macro rates, draft
  tendencies, roster pools), head-to-head table, and 3 preset drafts.
- Champion roles are **approximate primary roles**; brand-new champions (Locke, Yunara, Zaahen) get
  their role inferred from the players who pick them. A player's role is the majority vote of the
  champions they play.

**Web app (Vite + React + TypeScript, static, no backend)**

- `src/components/DraftBoard.tsx` — series state, Fearless lockout resolution
  (`lockedChampions` in `src/lib.ts`), slot editing, comfort panels.
- `src/components/ChampionPicker.tsx` — search/filter/sort picker with lock + usage enforcement.
- `src/components/ScoutingReport.tsx` + `charts.tsx` — scouting views and chart primitives
  (meters, stat tiles, bar rows, split bar) following a validated colour palette for dark surfaces.
- `src/types.ts` — typed shape of `aggregates.json`.
- `src/i18n.ts` — Chinese/English UI strings and the English → 国服中文 champion-name map used by
  both views and the picker search.

## Getting started

Prerequisites: Node 20+, Python 3.10+ (3.12 tested), git.

```bash
# 1. Clone the official hackathon dataset (LoL + meta only), outside git tracking
git clone --filter=blob:none --sparse \
  https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git \
  dataset/stl-hackathon-2026-grid-starter
cd dataset/stl-hackathon-2026-grid-starter && git sparse-checkout set lol meta && cd ../..

# 2. Run the data pipeline (writes web/public/data/aggregates.json, ~1 min)
cd data-pipeline
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python build_aggregates.py
cd ..

# 3. Run the web app
cd web
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in web/dist
```

`build_aggregates.py` accepts `--data-dir` (or env `STL_DATA_DIR`) if the dataset lives elsewhere.

## Built with JetBrains tools

- **WebStorm** — the React + TypeScript frontend (`web/`). Shared run configurations are committed
  under `.idea/runConfigurations/` (`Web: dev server`, `Web: production build`).
- **PyCharm** — the Python data pipeline (`data-pipeline/`). Run configuration
  `Pipeline: build aggregates` is included (sets `STL_DATA_DIR`).
- An AI assistant (Claude Code) was used as a pair programmer alongside the JetBrains IDEs; see the
  AI workflow story for details.

## Team

Solo submission — Chunheng Duo.

## License

Code: [MIT](LICENSE). Dataset: proprietary, see *License compliance* above.
