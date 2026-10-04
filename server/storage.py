"""Short-lived SQLite connections run on executor threads, never on the event loop."""

import hashlib
import secrets
import sqlite3
import time
from pathlib import Path


class Storage:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, token_hash TEXT UNIQUE, name TEXT, created REAL);
                CREATE TABLE IF NOT EXISTS races(id TEXT PRIMARY KEY, config TEXT, created REAL);
                CREATE TABLE IF NOT EXISTS results(race TEXT, user TEXT, name TEXT, ms INTEGER,
                    steps INTEGER, score INTEGER, PRIMARY KEY(race,user));
            """)

    def connect(self):
        return sqlite3.connect(self.path, timeout=10)

    def identity(self, name, token):
        digest = hashlib.sha256(token.encode()).hexdigest() if token else ""
        with self.connect() as db:
            row = (
                db.execute("SELECT id FROM users WHERE token_hash=?", (digest,)).fetchone()
                if token
                else None
            )
            if row:
                db.execute("UPDATE users SET name=? WHERE id=?", (name, row[0]))
                return row[0], token
            token = secrets.token_urlsafe(32)
            uid = secrets.token_hex(8)
            db.execute(
                "INSERT INTO users VALUES(?,?,?,?)",
                (uid, hashlib.sha256(token.encode()).hexdigest(), name, time.time()),
            )
            return uid, token

    def race(self, race_id, config):
        with self.connect() as db:
            db.execute("INSERT INTO races VALUES(?,?,?)", (race_id, config, time.time()))

    def result(self, race_id, player):
        with self.connect() as db:
            db.execute(
                "INSERT OR IGNORE INTO results VALUES(?,?,?,?,?,?)",
                (
                    race_id,
                    player.id,
                    player.name,
                    player.finish_ms,
                    player.steps,
                    player.score,
                ),
            )

    def leaderboard(self):
        with self.connect() as db:
            rows = db.execute(
                "SELECT user, MAX(name), COUNT(*), MAX(score), MIN(ms) FROM results WHERE ms IS NOT NULL GROUP BY user ORDER BY MAX(score) DESC, MIN(ms) ASC LIMIT 20"
            ).fetchall()
            return [dict(id=r[0], name=r[1], wins=r[2], score=r[3], best_ms=r[4]) for r in rows]
