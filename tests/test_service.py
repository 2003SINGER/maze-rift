import asyncio
import contextlib
import tempfile
import unittest
from pathlib import Path

from aiohttp import ClientSession, web

from server.app import Service, create_app
from server.game import Player, Room
from server.native import Core
from server.storage import Storage


async def receive_type(ws, kind, timeout=5):
    async with asyncio.timeout(timeout):
        while True:
            message = await ws.receive_json()
            if message.get("type") == kind:
                return message


class CoreBridgeTests(unittest.TestCase):
    def test_thread_safe_native_results(self):
        from concurrent.futures import ThreadPoolExecutor

        core = Core()

        def generate(seed):
            m = core.generate(21, 31, seed, 10, 2)
            return len(core.solve(m, m["entrances"][0], m["exits"][0])["path"])

        with ThreadPoolExecutor(max_workers=8) as pool:
            self.assertTrue(all(n > 0 for n in pool.map(generate, range(100))))

    def test_wall_speed_sequence_and_victory(self):
        maze = Core().parse("S0E\n111")
        room = Room("TEST", "p", maze, {})
        p = Player("p", "p", None)
        room.players[p.id] = p
        self.assertFalse(room.move(p, "right", 0, 1))
        room.phase, room.starts_at = "running", 1
        self.assertFalse(room.move(p, "down", 0, 1.1))
        self.assertTrue(room.move(p, "right", 1, 1.2))
        self.assertFalse(room.move(p, "right", 2, 1.21))
        self.assertFalse(room.move(p, "right", 1, 1.3))
        self.assertTrue(room.move(p, "right", 3, 1.4))
        self.assertEqual(p.steps, 2)
        self.assertIsNotNone(p.finish_ms)
        self.assertFalse(room.move(p, "left", 4, 1.5))

    def test_database_survives_reopen_and_deduplicates(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "test.db"
            db = Storage(path)
            uid, token = db.identity("name", "")
            self.assertEqual(Storage(path).identity("new", token)[0], uid)
            db.race("race", "{}")
            p = Player(uid, "new", None, finish_ms=1234, steps=5, score=9000)
            db.result("race", p)
            db.result("race", p)
            rows = Storage(path).leaderboard()
            self.assertEqual(rows[0]["wins"], 1)
            self.assertEqual(rows[0]["best_ms"], 1234)


class ServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.app = create_app(Path(self.tmp.name) / "db.sqlite", countdown=0.05, duration=30)
        self.runner = web.AppRunner(self.app)
        await self.runner.setup()
        self.site = web.TCPSite(self.runner, "127.0.0.1", 0)
        await self.site.start()
        port = self.site._server.sockets[0].getsockname()[1]
        self.url = f"http://127.0.0.1:{port}"
        self.http = ClientSession()
        self.sockets = []

    async def asyncTearDown(self):
        await asyncio.gather(*(s.close() for s in self.sockets))
        await self.http.close()
        await self.runner.cleanup()
        self.tmp.cleanup()

    async def client(self, name):
        ws = await self.http.ws_connect(self.url + "/ws")
        self.sockets.append(ws)
        await ws.send_json(dict(type="hello", name=name))
        welcome = await receive_type(ws, "welcome")
        return ws, welcome["id"]

    async def test_ready_burst_coalesces_state_broadcast(self):
        """100 ready intentions produce one snapshot, not 10,000 frames."""
        service = Service(Path(self.tmp.name) / "burst.sqlite")
        room = Room("BURST", "0", service.core.parse("S0E"), {})
        service.rooms[room.code] = room
        for i in range(100):
            p = Player(str(i), str(i), None, room=room.code)
            room.players[p.id] = p
        emitted, sent = asyncio.Event(), []

        async def capture(target, data):
            sent.append(data)
            emitted.set()

        service.broadcast = capture
        await asyncio.gather(
            *(service.dispatch(p, dict(type="ready")) for p in room.players.values())
        )
        self.assertEqual(sent, [])
        task = asyncio.create_task(service.ticker())
        try:
            await asyncio.wait_for(emitted.wait(), timeout=1)
            self.assertEqual(len(sent), 1)
            self.assertEqual(len(sent[0]["players"]), 100)
            self.assertTrue(all(p["ready"] for p in sent[0]["players"]))
            self.assertFalse(room.state_dirty)
        finally:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task

    async def test_lab_and_bad_inputs(self):
        for body in [
            dict(rows=10),
            dict(text="111"),
            dict(text="S0E", start=1, goal=99),
            dict(algorithm="oops"),
            [],
        ]:
            response = await self.http.post(self.url + "/api/lab", json=body)
            self.assertEqual(response.status, 400)
        response = await self.http.post(
            self.url + "/api/lab", json=dict(text="S00\n010\n00E", algorithm="all")
        )
        result = await response.json()
        self.assertTrue(result["result"]["complete"])
        self.assertEqual(len(result["result"]["paths"]), 2)

    async def test_move_ack_includes_authoritative_position_and_rejection(self):
        ws, uid = await self.client("ack")
        await ws.send_json(dict(type="create", size=5, seed=1))
        joined = await receive_type(ws, "joined")
        room = self.app["service"].rooms[joined["code"]]
        room.phase, room.starts_at = "running", asyncio.get_running_loop().time()
        room.deadline = room.starts_at + 30
        await ws.send_json(dict(type="move", direction="up", seq=0))
        rejected = await receive_type(ws, "move_ack")
        self.assertFalse(rejected["accepted"])
        self.assertEqual(rejected["pos"], room.maze["entrances"][0])
        self.assertEqual(rejected["steps"], 0)
        await asyncio.sleep(0.09)
        await ws.send_json(dict(type="move", direction="down", seq=1))
        accepted = await receive_type(ws, "move_ack")
        self.assertTrue(accepted["accepted"])
        self.assertEqual(accepted["seq"], 1)
        self.assertEqual(accepted["pos"], room.players[uid].pos)
        self.assertEqual(accepted["steps"], 1)

    async def test_two_players_rooms_permissions_signalling_and_cleanup(self):
        a, aid = await self.client("A")
        b, bid = await self.client("B")
        await a.send_json(dict(type="create", size=5, seed=1))
        joined = await receive_type(a, "joined")
        await b.send_json(dict(type="join", code=joined["code"]))
        await receive_type(b, "joined")
        await b.send_json(dict(type="start"))
        self.assertIn("host", (await receive_type(b, "error"))["message"])
        for ws in (a, b):
            await ws.send_json(dict(type="ready"))
        # Cross-connection writes have no global ordering. Start only after the
        # server has observed both ready messages, just like a real lobby host.
        while not all(p["ready"] for p in (await receive_type(a, "state"))["players"]):
            pass
        await a.send_json(dict(type="start"))
        while (await receive_type(a, "state"))["phase"] != "running":
            pass
        await b.send_json(dict(type="chat", text="Hello"))
        self.assertEqual((await receive_type(a, "chat"))["text"], "Hello")
        await a.send_json(dict(type="signal", target=bid, payload=dict(candidate={})))
        self.assertIn("channel", (await receive_type(a, "error"))["message"])
        await a.send_json(dict(type="voice_join", channel=1))
        await receive_type(a, "voice_peers")
        await b.send_json(dict(type="voice_join", channel=1))
        self.assertEqual((await receive_type(b, "voice_peers"))["ids"], [aid])
        await b.send_json(
            dict(
                type="signal",
                target=aid,
                payload=dict(description=dict(type="offer", sdp="test")),
            )
        )
        self.assertEqual((await receive_type(a, "signal"))["source"], bid)
        maze = joined["maze"]
        path = self.app["service"].core.solve(maze, maze["entrances"][0], maze["exits"][0])["path"]
        for seq, (x, y) in enumerate(zip(path, path[1:])):
            direction = {
                maze["cols"]: "down",
                -maze["cols"]: "up",
                1: "right",
                -1: "left",
            }[y - x]
            await a.send_json(dict(type="move", direction=direction, seq=seq))
            await asyncio.sleep(0.09)
        finish = await receive_type(a, "finish")
        self.assertEqual(finish["id"], aid)
        self.assertEqual(self.app["service"].store.leaderboard()[0]["id"], aid)
        await a.close()
        await asyncio.sleep(0.1)
        self.assertEqual(self.app["service"].rooms[joined["code"]].owner, bid)
        await b.close()
        await asyncio.sleep(0.1)
        self.assertEqual(len(self.app["service"].rooms), 0)


if __name__ == "__main__":
    unittest.main()
