#!/usr/bin/env python3
"""FearlessBench data pipeline.

Streams the official Cloud9 x JetBrains Sky's The Limit 2026 starter dataset
(League of Legends GRID event feeds + meta CSVs) and writes a compact
aggregate statistics file consumed by the web app.

Usage:
    STL_DATA_DIR=~/data/stl-hackathon-2026-grid-starter \
        python build_aggregates.py

License note: the GRID/Cloud9 dataset is licensed for hackathon use only.
Never commit the raw dataset or derived copies of it. The output of this
script contains only aggregate statistics (and tiny demo excerpts), which the
dataset README explicitly permits committing.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

try:
    import zstandard
except ImportError:  # pragma: no cover
    zstandard = None

FULL_STATE_RE = re.compile(r'"includesFullState":\s*true')

# Approximate primary role per champion (UI aid only). Flex picks exist; a
# player's role is derived by majority vote of the champions they play.
# Champions added after the data snapshot (e.g. Locke / Yunara / Zaahen) are
# inferred from the data itself.
CHAMP_ROLE = {
    "Aatrox": "TOP", "Ahri": "MID", "Akali": "MID", "Alistar": "SUPPORT",
    "Ambessa": "TOP", "Amumu": "JUNGLE", "Anivia": "MID", "Annie": "MID",
    "Aphelios": "BOT", "Ashe": "BOT", "Aurelion Sol": "MID", "Aurora": "MID",
    "Azir": "MID", "Bard": "SUPPORT", "Blitzcrank": "SUPPORT", "Brand": "SUPPORT",
    "Braum": "SUPPORT", "Caitlyn": "BOT", "Camille": "TOP", "Cassiopeia": "MID",
    "Cho'Gath": "TOP", "Corki": "MID", "Darius": "TOP", "Diana": "JUNGLE",
    "Dr. Mundo": "TOP", "Draven": "BOT", "Ekko": "JUNGLE", "Elise": "JUNGLE",
    "Ezreal": "BOT", "Fiddlesticks": "JUNGLE", "Fiora": "TOP", "Galio": "MID",
    "Gangplank": "TOP", "Garen": "TOP", "Gnar": "TOP", "Gragas": "JUNGLE",
    "Gwen": "TOP", "Hecarim": "JUNGLE", "Hwei": "MID", "Irelia": "TOP",
    "Ivern": "JUNGLE", "Janna": "SUPPORT", "Jarvan IV": "JUNGLE", "Jax": "TOP",
    "Jayce": "TOP", "Jhin": "BOT", "Jinx": "BOT", "K'Sante": "TOP",
    "Kai'Sa": "BOT", "Kalista": "BOT", "Karma": "SUPPORT", "Karthus": "JUNGLE",
    "Kassadin": "MID", "Kennen": "TOP", "Kha'Zix": "JUNGLE", "Kindred": "JUNGLE",
    "Kled": "TOP", "Kog'Maw": "BOT", "LeBlanc": "MID", "Lee Sin": "JUNGLE",
    "Leona": "SUPPORT", "Lillia": "JUNGLE", "Lissandra": "MID", "Lucian": "BOT",
    "Lulu": "SUPPORT", "Lux": "SUPPORT", "Malphite": "TOP", "Malzahar": "MID",
    "Maokai": "SUPPORT", "Mel": "SUPPORT", "Milio": "SUPPORT",
    "Miss Fortune": "BOT", "Mordekaiser": "TOP", "Morgana": "SUPPORT",
    "Naafiri": "MID", "Nami": "SUPPORT", "Nasus": "TOP", "Nautilus": "SUPPORT",
    "Neeko": "MID", "Nidalee": "JUNGLE", "Nilah": "BOT", "Nocturne": "JUNGLE",
    "Olaf": "TOP", "Orianna": "MID", "Ornn": "TOP", "Pantheon": "TOP",
    "Poppy": "JUNGLE", "Pyke": "SUPPORT", "Qiyana": "MID", "Quinn": "TOP",
    "Rakan": "SUPPORT", "Rammus": "JUNGLE", "Rek'Sai": "JUNGLE", "Rell": "SUPPORT",
    "Renata Glasc": "SUPPORT", "Renekton": "TOP", "Riven": "TOP", "Rumble": "TOP",
    "Ryze": "MID", "Sejuani": "JUNGLE", "Senna": "SUPPORT", "Seraphine": "SUPPORT",
    "Sett": "TOP", "Shen": "TOP", "Shyvana": "JUNGLE", "Singed": "TOP",
    "Sion": "TOP", "Sivir": "BOT", "Skarner": "JUNGLE", "Smolder": "BOT",
    "Sona": "SUPPORT", "Soraka": "SUPPORT", "Swain": "SUPPORT", "Sylas": "MID",
    "Syndra": "MID", "Tahm Kench": "SUPPORT", "Taliyah": "JUNGLE", "Talon": "MID",
    "Taric": "SUPPORT", "Thresh": "SUPPORT", "Tristana": "BOT",
    "Trundle": "JUNGLE", "Tryndamere": "TOP", "Twisted Fate": "MID",
    "Twitch": "BOT", "Udyr": "JUNGLE", "Urgot": "TOP", "Varus": "BOT",
    "Vayne": "BOT", "Veigar": "MID", "Vex": "MID", "Vi": "JUNGLE",
    "Viego": "JUNGLE", "Viktor": "MID", "Vladimir": "MID", "Volibear": "JUNGLE",
    "Warwick": "JUNGLE", "Wukong": "JUNGLE", "Xayah": "BOT", "Xerath": "MID",
    "Xin Zhao": "JUNGLE", "Yasuo": "MID", "Yone": "MID", "Yorick": "TOP",
    "Yuumi": "SUPPORT", "Zac": "JUNGLE", "Zed": "MID", "Zeri": "BOT",
    "Ziggs": "MID", "Zilean": "SUPPORT", "Zoe": "MID", "Zyra": "SUPPORT",
}

DRAKE_SUFFIX = "Drake"
ISO_RE = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?")


def parse_iso_duration(s: str | None) -> float | None:
    if not s:
        return None
    m = ISO_RE.fullmatch(s)
    if not m:
        return None
    h, mnt, sec = m.groups()
    return int(h or 0) * 3600 + int(mnt or 0) * 60 + float(sec or 0)


def read_csv(path: Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def pick_best_state(path: Path, valid_game_ids: set[str]) -> dict | None:
    """Return the most complete full seriesState in a feed file.

    Full states are snapshots; partial/delta events are ignored. A file can
    contain two sessions, so we score candidates by how many valid, finished
    games they cover and prefer valid ones.
    """
    best, best_score = None, -1
    with zstandard.open(str(path), "rt", encoding="utf-8") as fh:
        for line in fh:
            if not FULL_STATE_RE.search(line):
                continue
            env = json.loads(line)
            for ev in env.get("events", []):
                if not ev.get("includesFullState"):
                    continue
                st = ev.get("seriesState")
                if not st or not st.get("games"):
                    continue
                score = sum(
                    1
                    for g in st["games"]
                    if g.get("id") in valid_game_ids and g.get("finished")
                )
                if st.get("valid") is False:
                    score -= 100
                if score > best_score:
                    best, best_score = st, score
    return best


def extract_feed(data_dir: Path, series_ids: list[str], valid_games: dict[str, dict]):
    """Stream every LoL series feed once and extract draft + macro data."""
    feeds: dict[str, dict] = {}
    series_format: dict[str, str] = {}
    missing: list[str] = []

    for i, sid in enumerate(series_ids, 1):
        path = data_dir / "lol" / f"events_{sid}_grid.jsonl.zst"
        if not path.exists():
            missing.append(sid)
            continue
        gids = {g["game_id"] for g in valid_games.values() if g["series_id"] == sid}
        if not gids:
            continue
        st = pick_best_state(path, gids)
        if st is None:
            continue
        series_format[sid] = st.get("format") or ""
        for g in st.get("games", []):
            gid = g.get("id")
            if gid not in valid_games:
                continue
            actions = []
            for a in g.get("draftActions") or []:
                d = a.get("draftable") or {}
                if d.get("type") != "character":
                    continue
                actions.append(
                    {
                        "seq": a.get("sequenceNumber"),
                        "type": a.get("type"),  # ban | pick
                        "team_id": (a.get("drafter") or {}).get("id"),
                        "champ_id": d.get("id"),
                        "champ_name": d.get("name"),
                    }
                )
            actions.sort(key=lambda x: x["seq"] if x["seq"] is not None else 0)

            firsts: dict[str, list[str]] = {}
            first_kill: dict[str, bool] = {}
            kills: dict[str, int] = {}
            for t in g.get("teams", []):
                tid = str(t.get("id"))
                first_kill[tid] = bool(t.get("firstKill"))
                kills[tid] = t.get("kills") or 0
                firsts[tid] = [
                    o.get("type")
                    for o in (t.get("objectives") or [])
                    if o.get("completedFirst")
                ]
            feeds[gid] = {
                "series_id": sid,
                "game_number": g.get("gameNumber") or valid_games[gid]["game_number"],
                "format": series_format[sid],
                "actions": actions,
                "duration_s": parse_iso_duration(g.get("duration")),
                "first_kill": first_kill,
                "firsts": firsts,
                "kills": kills,
            }
        if i % 100 == 0:
            print(f"  feed {i}/{len(series_ids)}")

    if missing:
        print(f"  WARNING: {len(missing)} feed files missing: {missing[:5]}")
    return feeds, series_format


def has_first(types: list[str], predicate) -> bool:
    return any(predicate(t) for t in types)


def main() -> None:
    ap = argparse.ArgumentParser()
    repo_root = Path(__file__).resolve().parent.parent
    ap.add_argument(
        "--data-dir",
        default=os.environ.get(
            "STL_DATA_DIR",
            str(repo_root / "dataset" / "stl-hackathon-2026-grid-starter"),
        ),
    )
    ap.add_argument(
        "--out",
        default=str(
            Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "aggregates.json"
        ),
    )
    args = ap.parse_args()

    data_dir = Path(args.data_dir).expanduser().resolve()
    if not (data_dir / "meta" / "games.csv").exists():
        raise SystemExit(
            f"Data dir not found: {data_dir}\n"
            "Clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter "
            "with sparse checkout 'lol meta' and set STL_DATA_DIR."
        )
    if zstandard is None:
        raise SystemExit("Missing dependency: pip install -r requirements.txt")

    print(f"Reading meta CSVs from {data_dir}")
    games_all = [r for r in read_csv(data_dir / "meta" / "games.csv") if r["title"] == "lol"]
    valid_games = {
        r["game_id"]: r
        for r in games_all
        if r["session_valid"] == "True" and r["finished"] == "True"
    }
    rosters = [
        r
        for r in read_csv(data_dir / "meta" / "rosters.csv")
        if r["title"] == "lol"
        and r["participation_status"] == "active"
        and r["game_id"] in valid_games
    ]
    chars = {
        r["character_id"]: r["name"]
        for r in read_csv(data_dir / "meta" / "characters.csv")
        if r["title"] == "lol"
    }
    series_rows = {r["series_id"]: r for r in read_csv(data_dir / "lol" / "series.csv")}
    series_with_valid = sorted({g["series_id"] for g in valid_games.values()})

    print(f"Valid games: {len(valid_games)} | series: {len(series_with_valid)} | rosters: {len(rosters)}")

    print("Streaming GRID feeds (draft actions + macro objectives)...")
    feeds, series_format = extract_feed(data_dir, series_with_valid, valid_games)
    complete = sum(
        1
        for gid in valid_games
        if gid in feeds and len([a for a in feeds[gid]["actions"] if a["type"] == "pick"]) == 10
    )
    print(f"  feeds parsed for {len(feeds)} / {len(valid_games)} valid games; complete drafts: {complete}")

    # ------------------------------------------------------------------ roles
    known_roles = {c: r for c, r in CHAMP_ROLE.items() if c in chars.values()}
    unknown = sorted(set(chars.values()) - set(known_roles))

    # player -> games per champion (for role bootstrap)
    player_champ_games: dict[str, Counter] = defaultdict(Counter)
    player_names: dict[str, str] = {}
    player_team_games: dict[tuple[str, str], Counter] = defaultdict(Counter)
    for r in rosters:
        pid, cname = r["player_id"], r["character_name"]
        player_champ_games[pid][cname] += 1
        player_names[pid] = r["player_name"]
        player_team_games[(r["team_id"], pid)][cname] += 1

    bootstrap_role: dict[str, str] = {}
    for pid, cnt in player_champ_games.items():
        votes = Counter()
        for cname, n in cnt.items():
            if cname in known_roles:
                votes[known_roles[cname]] += n
        if votes:
            bootstrap_role[pid] = votes.most_common(1)[0][0]

    for cname in unknown:
        votes = Counter()
        for pid, cnt in player_champ_games.items():
            if cnt.get(cname) and pid in bootstrap_role:
                votes[bootstrap_role[pid]] += cnt[cname]
        known_roles[cname] = votes.most_common(1)[0][0] if votes else "FLEX"
    print("  inferred roles for new champions:", {c: known_roles[c] for c in unknown})

    # -------------------------------------------------------- champions stats
    champ_pick_games: dict[str, int] = Counter()
    champ_pick_wins: dict[str, int] = Counter()
    champ_bans: dict[str, int] = Counter()
    for r in rosters:
        cname = r["character_name"]
        champ_pick_games[cname] += 1
        if r["team_id"] == valid_games[r["game_id"]]["winner_team_id"]:
            champ_pick_wins[cname] += 1
    for f in feeds.values():
        for a in f["actions"]:
            if a["type"] == "ban":
                champ_bans[a["champ_name"]] += 1
    total_picks = sum(champ_pick_games.values())

    champions = []
    for cname in sorted(chars.values()):
        picks = champ_pick_games.get(cname, 0)
        wins = champ_pick_wins.get(cname, 0)
        bans = champ_bans.get(cname, 0)
        champions.append(
            {
                "name": cname,
                "id": next((cid for cid, n in chars.items() if n == cname), None),
                "role": known_roles.get(cname, "FLEX"),
                "picks": picks,
                "wins": wins,
                "win_rate": round(wins / picks, 4) if picks else None,
                "bans": bans,
                "pick_rate": round(picks / total_picks, 4) if total_picks else 0,
            }
        )
    champions.sort(key=lambda c: (-(c["picks"] + c["bans"]), c["name"]))

    # ------------------------------------------------------------ team rosters
    team_names: dict[str, str] = {}
    team_games: dict[str, dict] = defaultdict(
        lambda: {
            "games": 0, "wins": 0,
            "blue": {"games": 0, "wins": 0}, "red": {"games": 0, "wins": 0},
        }
    )
    team_series: dict[str, set] = defaultdict(set)
    team_game_ids: dict[str, list[str]] = defaultdict(list)
    h2h: dict[tuple[str, str], dict] = {}
    for g in valid_games.values():
        sid = g["series_id"]
        t1, t2 = g["team1_id"], g["team2_id"]
        team_names[t1], team_names[t2] = g["team1_name"], g["team2_name"]
        for tid, side, won in (
            (t1, g["team1_side"], g["winner_team_id"] == t1),
            (t2, g["team2_side"], g["winner_team_id"] == t2),
        ):
            s = team_games[tid]
            s["games"] += 1
            s["wins"] += int(won)
            s[side]["games"] += 1
            s[side]["wins"] += int(won)
            team_series[tid].add(sid)
            team_game_ids[tid].append(g["game_id"])
        key = tuple(sorted((t1, t2)))
        h = h2h.setdefault(
            key,
            {"a": key[0], "b": key[1], "games": 0, "a_wins": 0, "b_wins": 0, "last": ""},
        )
        h["games"] += 1
        if g["winner_team_id"] == key[0]:
            h["a_wins"] += 1
        elif g["winner_team_id"] == key[1]:
            h["b_wins"] += 1
        if g["started_at"] > h["last"]:
            h["last"] = g["started_at"]

    # most recent roster per team (players active in the team's latest game)
    team_latest_roster: dict[str, set[str]] = {}
    for tid, gids in team_game_ids.items():
        latest_gid = max(gids, key=lambda gid: valid_games[gid]["started_at"] or "")
        team_latest_roster[tid] = {
            r["player_id"] for r in rosters if r["game_id"] == latest_gid and r["team_id"] == tid
        }

    # ------------------------------------------------------- team draft + macro
    team_first_picks: dict[str, Counter] = defaultdict(Counter)
    team_bans: dict[str, Counter] = defaultdict(Counter)
    team_picks: dict[str, Counter] = defaultdict(Counter)
    team_macro = {
        tid: {
            "games_with_feed": 0,
            "first_blood": 0,
            "first_tower": 0,
            "first_drake": 0,
            "first_voidgrub": 0,
            "first_herald": 0,
            "first_baron": 0,
            "first_atakhan": 0,
            "durations": [],
        }
        for tid in team_games
    }
    for g in valid_games.values():
        gid = g["game_id"]
        f = feeds.get(gid)
        if not f:
            continue
        for tid in (g["team1_id"], g["team2_id"]):
            m = team_macro[tid]
            m["games_with_feed"] += 1
            if f["first_kill"].get(tid):
                m["first_blood"] += 1
            firsts = f["firsts"].get(tid, [])
            if "destroyTower" in firsts:
                m["first_tower"] += 1
            if has_first(firsts, lambda t: t.endswith(DRAKE_SUFFIX)):
                m["first_drake"] += 1
            if "slayVoidGrub" in firsts:
                m["first_voidgrub"] += 1
            if "slayRiftHerald" in firsts:
                m["first_herald"] += 1
            if "slayBaron" in firsts:
                m["first_baron"] += 1
            if "slayVoraciousAtakhan" in firsts:
                m["first_atakhan"] += 1
            if f["duration_s"]:
                m["durations"].append(f["duration_s"])
        picks_by_team: dict[str, list[dict]] = defaultdict(list)
        for a in f["actions"]:
            if a["type"] == "pick":
                team_picks[a["team_id"]][a["champ_name"]] += 1
                picks_by_team[a["team_id"]].append(a)
            elif a["type"] == "ban":
                team_bans[a["team_id"]][a["champ_name"]] += 1
        for tid, acts in picks_by_team.items():
            acts.sort(key=lambda a: a["seq"])
            if acts:
                team_first_picks[tid][acts[0]["champ_name"]] += 1

    # ------------------------------------------------------------ player stats
    player_stats: dict[str, dict] = {}
    for pid, champs_cnt in player_champ_games.items():
        total = sum(champs_cnt.values())
        wins = sum(
            1
            for r in rosters
            if r["player_id"] == pid and r["team_id"] == valid_games[r["game_id"]]["winner_team_id"]
        )
        player_stats[pid] = {
            "id": pid,
            "name": player_names[pid],
            "role": bootstrap_role.get(pid, "FLEX"),
            "games": total,
            "wins": wins,
            "unique_champs": len(champs_cnt),
        }

    def pool_for(counter: Counter) -> list[dict]:
        pool = []
        for cname, n in counter.most_common():
            pool.append({"name": cname, "role": known_roles.get(cname, "FLEX"), "games": n})
        return pool

    def pool_wins(counter: Counter, rows: list[dict]) -> list[dict]:
        """Attach wins to a champion pool using roster rows."""
        wins = Counter()
        for r in rows:
            if r["team_id"] == valid_games[r["game_id"]]["winner_team_id"]:
                wins[r["character_name"]] += 1
        out = []
        for cname, n in counter.most_common():
            w = wins.get(cname, 0)
            out.append(
                {
                    "name": cname,
                    "role": known_roles.get(cname, "FLEX"),
                    "games": n,
                    "wins": w,
                    "win_rate": round(w / n, 3) if n else None,
                }
            )
        return out

    rows_by_player: dict[str, list[dict]] = defaultdict(list)
    rows_by_team_player: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for r in rosters:
        rows_by_player[r["player_id"]].append(r)
        rows_by_team_player[(r["team_id"], r["player_id"])].append(r)

    players_out = []
    for pid, p in player_stats.items():
        pool = pool_wins(player_champ_games[pid], rows_by_player[pid])
        players_out.append({**p, "pool": pool})
    players_out.sort(key=lambda p: (-p["games"], p["name"]))

    # ------------------------------------------------------------------- teams
    def rate(num: int, den: int):
        return round(num / den, 3) if den else None

    teams_out = []
    for tid, s in team_games.items():
        m = team_macro[tid]
        den = m["games_with_feed"]
        durs = m["durations"]
        roster_players = []
        for pid in sorted(team_latest_roster.get(tid, set())):
            rows = rows_by_team_player.get((tid, pid))
            if not rows:
                continue
            cnt = Counter(r["character_name"] for r in rows)
            roster_players.append(
                {
                    "id": pid,
                    "name": player_names.get(pid, pid),
                    "role": bootstrap_role.get(pid, "FLEX"),
                    "games_for_team": len(rows),
                    "pool": pool_wins(cnt, rows),
                }
            )
        role_order = {"TOP": 0, "JUNGLE": 1, "MID": 2, "BOT": 3, "SUPPORT": 4}
        roster_players.sort(key=lambda p: role_order.get(p["role"], 9))
        teams_out.append(
            {
                "id": tid,
                "name": team_names[tid],
                "series": len(team_series[tid]),
                "games": s["games"],
                "wins": s["wins"],
                "win_rate": rate(s["wins"], s["games"]),
                "blue": {**s["blue"], "win_rate": rate(s["blue"]["wins"], s["blue"]["games"])},
                "red": {**s["red"], "win_rate": rate(s["red"]["wins"], s["red"]["games"])},
                "players": roster_players,
                "first_picks": team_first_picks[tid].most_common(10),
                "bans": team_bans[tid].most_common(12),
                "picks": team_picks[tid].most_common(20),
                "macro": {
                    "games_with_feed": den,
                    "first_blood_rate": rate(m["first_blood"], den),
                    "first_tower_rate": rate(m["first_tower"], den),
                    "first_drake_rate": rate(m["first_drake"], den),
                    "first_voidgrub_rate": rate(m["first_voidgrub"], den),
                    "first_herald_rate": rate(m["first_herald"], den),
                    "first_baron_rate": rate(m["first_baron"], den),
                    "first_atakhan_rate": rate(m["first_atakhan"], den),
                    "avg_duration_min": round(sum(durs) / len(durs) / 60, 1) if durs else None,
                },
            }
        )
    teams_out.sort(key=lambda t: (-t["series"], t["name"]))

    # ----------------------------------------------------------------- presets
    def build_preset(sid: str) -> dict | None:
        gs = sorted(
            (g for g in valid_games.values() if g["series_id"] == sid),
            key=lambda g: int(g["game_number"]),
        )
        if not gs:
            return None
        games_out = []
        for g in gs:
            f = feeds.get(g["game_id"])
            if not f:
                return None
            picks = [a for a in f["actions"] if a["type"] == "pick"]
            bans = [a for a in f["actions"] if a["type"] == "ban"]
            if len(picks) != 10 or len(bans) < 8:
                return None
            games_out.append(
                {
                    "game_number": int(g["game_number"]),
                    "winner_team_id": g["winner_team_id"],
                    "blue_team_id": g["team1_id"] if g["team1_side"] == "blue" else g["team2_id"],
                    "red_team_id": g["team1_id"] if g["team1_side"] == "red" else g["team2_id"],
                    "actions": f["actions"],
                }
            )
        sr = series_rows.get(sid, {})
        return {
            "series_id": sid,
            "event": sr.get("event", ""),
            "stage": sr.get("stage", ""),
            "date": (sr.get("scheduled_start") or "")[:10],
            "format": series_format.get(sid) or f"best-of-{max(3, len(games_out))}",
            "teams": [
                {"id": gs[0]["team1_id"], "name": gs[0]["team1_name"]},
                {"id": gs[0]["team2_id"], "name": gs[0]["team2_name"]},
            ],
            "games": games_out,
        }

    candidates = []
    for sid in series_with_valid:
        sr = series_rows.get(sid, {})
        gs = [g for g in valid_games.values() if g["series_id"] == sid]
        candidates.append((sr.get("scheduled_start") or "", sid, sr.get("teams", ""), len(gs)))
    candidates.sort(reverse=True)

    preset_ids: list[str] = []

    def add_preset(pred, label):
        for date, sid, teams, n in candidates:
            if sid in preset_ids or not pred(teams, n):
                continue
            if build_preset(sid):
                preset_ids.append(sid)
                print(f"  preset: {sid} ({label}) {teams} {date[:10]} games={n}")
                return

    add_preset(lambda t, n: "Cloud9" in t and n >= 3, "latest Cloud9 multi-game series")
    add_preset(lambda t, n: "Cloud9" in t and n >= 5, "latest Cloud9 game 5 series")
    add_preset(lambda t, n: n >= 5, "latest 5-game series")
    presets = [p for p in (build_preset(s) for s in preset_ids) if p]

    # ------------------------------------------------------------------ output
    dates = sorted(g["started_at"] for g in valid_games.values() if g["started_at"])
    patches = Counter(g["patch"] for g in valid_games.values() if g["patch"])
    out = {
        "meta": {
            "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "source": "GRID event feeds via Cloud9 x JetBrains Sky's The Limit 2026 starter dataset",
            "valid_games": len(valid_games),
            "series": len(series_with_valid),
            "teams": len(teams_out),
            "players": len(players_out),
            "champions": len(champions),
            "feed_coverage_games": len(feeds),
            "complete_drafts": complete,
            "date_range": [dates[0][:10] if dates else None, dates[-1][:10] if dates else None],
            "patches": [p for p, _ in patches.most_common()],
            "role_note": "Roles are approximate primary roles; flex picks exist.",
        },
        "champions": champions,
        "players": players_out,
        "teams": teams_out,
        "h2h": sorted(h2h.values(), key=lambda h: -h["games"]),
        "presets": presets,
    }

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    size_kb = out_path.stat().st_size / 1024
    print(f"Wrote {out_path} ({size_kb:.0f} KB)")
    print(
        f"  champions={len(champions)} players={len(players_out)} teams={len(teams_out)} "
        f"h2h_pairs={len(h2h)} presets={len(presets)}"
    )


if __name__ == "__main__":
    main()
