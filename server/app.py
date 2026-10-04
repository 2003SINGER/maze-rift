import argparse
import asyncio
import contextlib
import json
import logging
import os
import secrets
import time
from pathlib import Path

from aiohttp import WSMsgType, web

from .game import PALETTE, Player, Room
from .native import ROOT, Core
from .storage import Storage

LOG = logging.getLogger("maze-rift")


def integer(value, minimum, maximum):
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError(f"Expected integer {minimum}..{maximum}")
    return value


def config(data):
    size = integer(data.get("size", 21), 5, 61)
    rows = integer(data.get("rows", size), 5, 61)
    cols = integer(data.get("cols", size), 5, 61)
    if rows % 2 == 0 or cols % 2 == 0:
        raise ValueError("Rows and columns must be odd")
    return dict(
        rows=rows,
        cols=cols,
        seed=integer(data.get("seed", secrets.randbits(32)), 0, 2**32 - 1),
        braid=integer(data.get("braid", 8), 0, 30),
        gates=integer(data.get("gates", 1), 1, min(4, (cols - 1) // 2)),
        public=bool(data.get("public", True)),
    )


class Service:
    def __init__(self, database, countdown=3, duration=300):
        self.core = Core()
        self.store = Storage(database)
        self.players, self.rooms = {}, {}
        self.countdown, self.duration = countdown, duration
        self.lab_slots = asyncio.Semaphore(4)
        self.stats = dict(connections=0, accepted_moves=0, max_room_players=0)

    async def send(self, player, data):
        if player.ws.closed:
            return
        try:
            await asyncio.wait_for(player.ws.send_json(data), timeout=1)
        except TimeoutError:
            LOG.warning("Closing slow WebSocket for player %s", player.id)
            await player.ws.close()
        except (ConnectionError, RuntimeError):
            await player.ws.close()

    async def broadcast(self, room, data):
        await asyncio.gather(*(self.send(p, data) for p in list(room.players.values())))

    def lobby(self):
        return dict(
            type="lobby",
            rooms=[
                dict(
                    code=r.code,
                    count=len(r.players),
                    phase=r.phase,
                    rows=r.maze["rows"],
                    cols=r.maze["cols"],
                )
                for r in self.rooms.values()
                if r.config["public"]
            ],
        )

    async def leave(self, player):
        room = self.rooms.get(player.room)
        if not room:
            return
        room.players.pop(player.id, None)
        had_voice = bool(player.voice)
        player.room, player.voice = "", 0
        if not room.players:
            self.rooms.pop(room.code, None)
        else:
            if room.owner == player.id:
                room.owner = next(iter(room.players))
            if had_voice:
                await self.broadcast(room, dict(type="voice_left", id=player.id))
            room.state_dirty = True

    async def join(self, player, room):
        if len(room.players) >= 100:
            raise ValueError("Room is full (100 players)")
        await self.leave(player)
        player.room, player.pos = room.code, room.maze["entrances"][0]
        player.steps, player.finish_ms, player.score = 0, None, 0
        player.ready, player.spectator = False, room.phase != "waiting"
        player.color = PALETTE[len(room.players) % len(PALETTE)]
        room.players[player.id] = player
        self.stats["max_room_players"] = max(self.stats["max_room_players"], len(room.players))
        await self.send(player, dict(type="joined", code=room.code, maze=room.maze))
        room.state_dirty = True

    async def new_room(self, player, data):
        if len(self.rooms) >= 32:
            raise ValueError("Server room limit reached")
        settings = config(data)
        async with self.lab_slots:
            maze = await asyncio.to_thread(
                self.core.generate,
                settings["rows"],
                settings["cols"],
                settings["seed"],
                settings["braid"],
                settings["gates"],
            )
        code = secrets.token_hex(3).upper()
        while code in self.rooms:
            code = secrets.token_hex(3).upper()
        room = Room(code, player.id, maze, settings)
        self.rooms[code] = room
        await self.join(player, room)

    async def dispatch(self, player, data):
        action = data.get("type")
        room = self.rooms.get(player.room)
        now = time.monotonic()
        # Global per-connection token window also bounds chat/signalling traffic.
        while player.messages and now - player.messages[0] > 1:
            player.messages.popleft()
        if len(player.messages) >= 40:
            raise ValueError("Too many messages; slow down")
        player.messages.append(now)
        if action == "ping":
            await self.send(player, dict(type="pong", stamp=data.get("stamp")))
        elif action == "lobby":
            await self.send(player, self.lobby())
        elif action == "create":
            await self.new_room(player, data)
        elif action == "match":
            found = next(
                (
                    r
                    for r in self.rooms.values()
                    if r.config["public"] and r.phase == "waiting" and len(r.players) < 100
                ),
                None,
            )
            if found:
                await self.join(player, found)
            else:
                await self.new_room(player, data)
        elif action == "join":
            found = self.rooms.get(str(data.get("code", "")).strip().upper())
            if not found:
                raise ValueError("Room not found")
            if room is found:
                return
            await self.join(player, found)
        elif action == "leave":
            await self.leave(player)
            await self.send(player, dict(type="left"))
        elif action == "ready" and room:
            if room.phase != "waiting":
                raise ValueError("Race already started")
            player.ready = not player.ready
            room.state_dirty = True
        elif action == "start" and room:
            if room.owner != player.id or room.phase != "waiting":
                raise ValueError("Only the host can start a waiting room")
            if not all(p.ready for p in room.players.values()):
                raise ValueError("Wait until everyone is ready")
            room.race_id = secrets.token_hex(12)
            room.phase = "starting"
            await asyncio.to_thread(self.store.race, room.race_id, json.dumps(room.config))
            room.phase, room.starts_at = "countdown", time.monotonic() + self.countdown
            room.ended_at = 0
            room.deadline = room.starts_at + self.duration
            for p in room.players.values():
                p.seq, p.last_move = -1, 0
            room.state_dirty = True
        elif action == "restart" and room:
            if room.owner != player.id or room.phase != "finished":
                raise ValueError("Restart is available to the host after the race")
            room.phase, room.starts_at = "waiting", 0
            for p in room.players.values():
                p.pos, p.steps, p.finish_ms, p.score = (
                    room.maze["entrances"][0],
                    0,
                    None,
                    0,
                )
                p.ready, p.spectator = False, False
            room.state_dirty = True
        elif action == "move" and room:
            if data.get("direction") not in ("up", "down", "left", "right"):
                raise ValueError("Invalid direction")
            seq = integer(data.get("seq"), 0, 2**31 - 1)
            finished_before = player.finish_ms
            accepted = room.move(player, data["direction"], seq)
            if accepted:
                self.stats["accepted_moves"] += 1
            # Delivery timing may bunch requests even when a client sends at
            # steady intervals. An acknowledgement distinguishes a rejected
            # intention from a lost update without trusting client coordinates.
            await self.send(
                player,
                dict(type="move_ack", seq=seq, accepted=accepted, pos=player.pos, steps=player.steps),
            )
            if finished_before is None and player.finish_ms is not None:
                await asyncio.to_thread(self.store.result, room.race_id, player)
                await self.broadcast(
                    room,
                    dict(
                        type="finish",
                        id=player.id,
                        name=player.name,
                        ms=player.finish_ms,
                        score=player.score,
                    ),
                )
        elif action == "chat" and room:
            text = data.get("text")
            if not isinstance(text, str) or not 1 <= len(text.strip()) <= 200:
                raise ValueError("Message length must be 1..200")
            await self.broadcast(room, dict(type="chat", name=player.name, text=text.strip()))
        elif action == "voice_join" and room:
            channel = integer(data.get("channel", 1), 1, 25)
            peers = [p for p in room.players.values() if p.voice == channel and p.id != player.id]
            if len(peers) >= 8:
                raise ValueError("Voice channel is full (8 people)")
            if player.voice:
                await self.broadcast(room, dict(type="voice_left", id=player.id))
            player.voice = channel
            await self.send(player, dict(type="voice_peers", ids=[p.id for p in peers]))
            room.state_dirty = True
        elif action == "voice_leave" and room:
            player.voice = 0
            await self.broadcast(room, dict(type="voice_left", id=player.id))
            room.state_dirty = True
        elif action == "signal" and room:
            target = room.players.get(data.get("target"))
            if not target or not player.voice or player.voice != target.voice:
                raise ValueError("Voice peer is outside your channel")
            payload = data.get("payload")
            if not isinstance(payload, dict) or len(json.dumps(payload)) > 16000:
                raise ValueError("Invalid voice signal")
            await self.send(target, dict(type="signal", source=player.id, payload=payload))
        else:
            raise ValueError("Action is unavailable")

    async def websocket(self, request):
        origin = request.headers.get("Origin")
        if origin and origin.split("//", 1)[-1] != request.host:
            raise web.HTTPForbidden(text="Origin mismatch")
        if len(self.players) >= 500:
            raise web.HTTPServiceUnavailable(text="Server connection limit")
        ws = web.WebSocketResponse(heartbeat=20, max_msg_size=20000, compress=False)
        await ws.prepare(request)
        player = None
        try:
            message = await ws.receive(timeout=10)
            if message.type != WSMsgType.TEXT:
                raise ValueError("Send hello first")
            data = json.loads(message.data)
            if not isinstance(data, dict) or data.get("type") != "hello":
                raise ValueError("Send hello first")
            name, token = data.get("name", "Explorer"), data.get("token", "")
            if (
                not isinstance(name, str)
                or not 1 <= len(name.strip()) <= 20
                or not isinstance(token, str)
                or len(token) > 100
            ):
                raise ValueError("Invalid nickname or identity token")
            uid, token = await asyncio.to_thread(self.store.identity, name.strip(), token)
            if uid in self.players:
                raise ValueError("This identity is already connected; use another browser profile")
            player = Player(uid, name.strip(), ws)
            self.players[uid] = player
            self.stats["connections"] += 1
            await self.send(player, dict(type="welcome", id=uid, token=token))
            await self.send(player, self.lobby())
            async for message in ws:
                if message.type == WSMsgType.TEXT:
                    try:
                        data = json.loads(message.data)
                        if not isinstance(data, dict):
                            raise ValueError("Message must be an object")
                        await self.dispatch(player, data)
                    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as e:
                        await self.send(player, dict(type="error", message=str(e)))
                elif message.type == WSMsgType.ERROR:
                    break
        except (ValueError, TimeoutError, json.JSONDecodeError) as e:
            if not ws.closed:
                await ws.send_json(dict(type="error", message=str(e)))
        finally:
            if player:
                await self.leave(player)
                self.players.pop(player.id, None)
            await ws.close()
        return ws

    async def ticker(self):
        tick = 0
        while True:
            started = time.monotonic()
            for room in list(self.rooms.values()):
                racers = [p for p in room.players.values() if not p.spectator]
                if room.phase == "countdown" and started >= room.starts_at:
                    room.phase = "running"
                if room.phase == "running" and (
                    started >= room.deadline or all(p.finish_ms is not None for p in racers)
                ):
                    room.phase = "finished"
                    room.ended_at = started
                    await asyncio.gather(
                        *(asyncio.to_thread(self.store.result, room.race_id, p) for p in racers)
                    )
                # Coalesce joins/readiness/channel changes at the same 20 Hz
                # boundary as movement. Broadcasting a full 100-player snapshot
                # per ready click makes a simultaneous ready burst O(players^2).
                if room.phase != "waiting" or room.state_dirty:
                    # Clear BEFORE awaiting sends so changes arriving during
                    # backpressure remain dirty and are sent on the next tick.
                    room.state_dirty = False
                    await self.broadcast(room, room.snapshot())
            if tick % 20 == 0:
                await asyncio.gather(
                    *(self.send(p, self.lobby()) for p in list(self.players.values()) if not p.room)
                )
            tick += 1
            await asyncio.sleep(max(0.001, 0.05 - (time.monotonic() - started)))

    async def lab(self, request):
        try:
            data = await request.json()
            if not isinstance(data, dict):
                raise ValueError("Body must be an object")
            async with self.lab_slots:
                if "text" in data:
                    if not isinstance(data["text"], str):
                        raise ValueError("Maze text must be a string")
                    maze = await asyncio.to_thread(self.core.parse, data["text"])
                else:
                    cfg = config(data)
                    maze = await asyncio.to_thread(
                        self.core.generate,
                        cfg["rows"],
                        cfg["cols"],
                        cfg["seed"],
                        cfg["braid"],
                        cfg["gates"],
                    )
                start = integer(data.get("start", maze["entrances"][0]), 0, len(maze["cells"]) - 1)
                goal = integer(data.get("goal", maze["exits"][0]), 0, len(maze["cells"]) - 1)
                algorithm = data.get("algorithm", "bfs")
                begin = time.perf_counter()
                if algorithm == "all":
                    result = await asyncio.to_thread(self.core.paths, maze, start, goal, 1000)
                elif algorithm in ("bfs", "dfs", "astar"):
                    result = await asyncio.to_thread(self.core.solve, maze, start, goal, algorithm)
                else:
                    raise ValueError("Unknown algorithm")
                return web.json_response(
                    dict(
                        maze=maze,
                        result=result,
                        duration_ms=round((time.perf_counter() - begin) * 1000, 3),
                    )
                )
        except (ValueError, TypeError, KeyError) as e:
            return web.json_response(dict(error=str(e)), status=400)


def create_app(database=None, countdown=3, duration=300):
    service = Service(database or ROOT / "data" / "rift.sqlite3", countdown, duration)
    app = web.Application(client_max_size=25000)
    app["service"] = service
    app.router.add_get("/ws", service.websocket)
    app.router.add_post("/api/lab", service.lab)

    async def health(request):
        return web.json_response(
            dict(
                ok=True,
                rooms=len(service.rooms),
                players=len(service.players),
                **service.stats,
            )
        )

    async def leaderboard(request):
        return web.json_response(await asyncio.to_thread(service.store.leaderboard))

    async def index(request):
        return web.FileResponse(ROOT / "web" / "index.html")

    app.router.add_get("/api/health", health)
    app.router.add_get("/api/leaderboard", leaderboard)

    async def rtc_config(request):
        return web.json_response(
            dict(ice_servers=json.loads(os.environ.get("RIFT_ICE_SERVERS", "[]")))
        )

    app.router.add_get("/api/config", rtc_config)
    app.router.add_get("/", index)
    app.router.add_static("/", ROOT / "web", show_index=False)

    async def lifecycle(app):
        task = asyncio.create_task(service.ticker())
        yield
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task
        await asyncio.gather(*(p.ws.close() for p in list(service.players.values())))

    app.cleanup_ctx.append(lifecycle)
    return app


def main():
    parser = argparse.ArgumentParser(description="Maze Rift authoritative game service")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--database", type=Path)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    web.run_app(create_app(args.database), host=args.host, port=args.port)


if __name__ == "__main__":
    main()
