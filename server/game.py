"""Room state is owned by one asyncio loop; clients send intentions, never positions."""

import time
from collections import deque
from dataclasses import dataclass, field

PALETTE = ["#f6bd60", "#61ddba", "#a29bfe", "#f48498", "#63b7ef", "#e0cbff"]


@dataclass
class Player:
    id: str
    name: str
    ws: object
    room: str = ""
    pos: int = 0
    steps: int = 0
    ready: bool = False
    spectator: bool = False
    finish_ms: int | None = None
    score: int = 0
    last_move: float = 0
    seq: int = -1
    voice: int = 0
    color: str = PALETTE[0]
    messages: deque = field(default_factory=deque)


class Room:
    def __init__(self, code, owner, maze, config):
        self.code, self.owner, self.maze, self.config = code, owner, maze, config
        self.players = {}
        self.phase = "waiting"
        self.starts_at = 0.0
        self.deadline = 0.0
        self.ended_at = 0.0
        self.race_id = ""
        self.distance = self.distances()
        self.revision = 0
        self.state_dirty = True

    def distances(self):
        """One multi-source BFS ranks everybody by distance to the nearest exit.

        Distances depend only on the maze, so compute once per room, not on each
        player's move. Finished racers are ranked by time instead of distance.
        """
        m = self.maze
        dist = [-1] * len(m["cells"])
        q = deque(m["exits"])
        for pos in q:
            dist[pos] = 0
        while q:
            pos = q.popleft()
            row, col = divmod(pos, m["cols"])
            for dr, dc in ((-1, 0), (0, 1), (1, 0), (0, -1)):
                r, c = row + dr, col + dc
                if 0 <= r < m["rows"] and 0 <= c < m["cols"]:
                    n = r * m["cols"] + c
                    if not m["cells"][n] and dist[n] == -1:
                        dist[n] = dist[pos] + 1
                        q.append(n)
        return dist

    def move(self, player, direction, seq, now=None):
        """Apply a validated direction, never a client-reported position or score.

        Sequence numbers are consumed even when rate-limited so an old request
        cannot be replayed later. Monotonic server time owns movement and timing.
        """
        now = time.monotonic() if now is None else now
        if self.phase != "running" or player.spectator or player.finish_ms is not None:
            return False
        if seq <= player.seq:
            return False
        player.seq = seq
        if now - player.last_move < 0.08:
            return False
        player.last_move = now
        directions = {"up": (-1, 0), "right": (0, 1), "down": (1, 0), "left": (0, -1)}
        dr, dc = directions[direction]
        r, c = divmod(player.pos, self.maze["cols"])
        r, c = r + dr, c + dc
        if not (0 <= r < self.maze["rows"] and 0 <= c < self.maze["cols"]):
            return False
        pos = r * self.maze["cols"] + c
        if self.maze["cells"][pos]:
            return False
        player.pos = pos
        player.steps += 1
        if pos in self.maze["exits"]:
            player.finish_ms = max(0, int((now - self.starts_at) * 1000))
            optimum = self.distance[self.maze["entrances"][0]]
            player.score = max(
                1, 10000 - player.finish_ms // 100 - max(0, player.steps - optimum) * 15
            )
        self.revision += 1
        return True

    def snapshot(self):
        now = time.monotonic()
        ranked = sorted(
            self.players.values(),
            key=lambda p: (
                p.spectator,
                p.finish_ms is None,
                p.finish_ms if p.finish_ms is not None else self.distance[p.pos],
                p.steps,
                p.id,
            ),
        )
        return {
            "type": "state",
            "code": self.code,
            "owner": self.owner,
            "phase": self.phase,
            "revision": self.revision,
            "config": self.config,
            "countdown_ms": max(0, int((self.starts_at - now) * 1000)),
            "elapsed_ms": max(0, int(((self.ended_at or now) - self.starts_at) * 1000))
            if self.starts_at
            else 0,
            "remaining_ms": max(0, int((self.deadline - now) * 1000)),
            "players": [
                dict(
                    id=p.id,
                    name=p.name,
                    pos=p.pos,
                    steps=p.steps,
                    ready=p.ready,
                    spectator=p.spectator,
                    finish_ms=p.finish_ms,
                    score=p.score,
                    color=p.color,
                    voice=p.voice,
                    distance=self.distance[p.pos],
                    rank=i + 1,
                )
                for i, p in enumerate(ranked)
            ],
        }
