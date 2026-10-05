"""Run 100 real WebSocket racers on one maze, verify every finish and persistence."""

import argparse
import asyncio
import json
import statistics
import tempfile
import time
from pathlib import Path

from aiohttp import ClientSession, TCPConnector, web

from server.app import create_app


async def main(count, report):
    with tempfile.TemporaryDirectory() as tmp:
        app = create_app(Path(tmp) / "load.db", countdown=2, duration=300)
        runner = web.AppRunner(app, access_log=None)
        await runner.setup()
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        url = f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}"
        latencies, all_finish = [], []
        sockets, tasks = [], []
        queues = [
            {kind: asyncio.Queue() for kind in ("joined", "pong", "finish", "state", "move_ack")}
            for _ in range(count)
        ]
        async with ClientSession(connector=TCPConnector(limit=0)) as http:

            async def connect(i):
                ws = await http.ws_connect(url + "/ws")
                sockets.append(ws)
                await ws.send_json(dict(type="hello", name=f"load-{i:03}"))
                welcome = await ws.receive_json()
                assert welcome["type"] == "welcome", welcome
                return ws, welcome["id"]

            clients = await asyncio.gather(*(connect(i) for i in range(count)))

            async def reader(i, ws):
                async for message in ws:
                    data = json.loads(message.data)
                    if data["type"] == "error":
                        raise AssertionError(data)
                    if data["type"] in ("joined", "pong", "state", "move_ack") or (
                        data["type"] == "finish" and data["id"] == clients[i][1]
                    ):
                        await queues[i][data["type"]].put(data)

            tasks = [asyncio.create_task(reader(i, ws)) for i, (ws, _) in enumerate(clients)]

            async def wait(i, kind, predicate=lambda d: True):
                async with asyncio.timeout(30):
                    while True:
                        d = await queues[i][kind].get()
                        if predicate(d):
                            return d

            host = clients[0][0]
            await host.send_json(dict(type="create", rows=15, cols=15, seed=42, braid=8))
            joined = await wait(0, "joined")
            for i, (ws, _) in enumerate(clients[1:], 1):
                await ws.send_json(dict(type="join", code=joined["code"]))
                await wait(i, "joined")
            await asyncio.gather(*(ws.send_json(dict(type="ready")) for ws, _ in clients))
            await wait(
                0,
                "state",
                lambda d: len(d["players"]) == count and all(p["ready"] for p in d["players"]),
            )
            await host.send_json(dict(type="start"))
            await asyncio.gather(
                *(wait(i, "state", lambda d: d["phase"] == "running") for i in range(count))
            )
            room = app["service"].rooms[joined["code"]]
            assert len(room.players) == count
            maze = joined["maze"]
            path = app["service"].core.solve(maze, maze["entrances"][0], maze["exits"][0])["path"]

            # Drain state packets continuously; measure ping -> pong application RTT.
            async def racer(i, ws, uid):
                seq = 0
                for step, (a, b) in enumerate(zip(path, path[1:])):
                    direction = {
                        maze["cols"]: "down",
                        -maze["cols"]: "up",
                        1: "right",
                        -1: "left",
                    }[b - a]
                    for attempt in range(10):
                        await ws.send_json(dict(type="move", direction=direction, seq=seq))
                        ack = await wait(i, "move_ack", lambda d: d["seq"] == seq)
                        seq += 1
                        if ack["accepted"]:
                            assert ack["pos"] == b and ack["steps"] == step + 1, ack
                            break
                        # Preserve the server's rate limit; retry the SAME graph
                        # edge with a fresh sequence, not by teleporting or relaxing
                        # validation. Real network arrival gaps need not equal send gaps.
                        await asyncio.sleep(0.11)
                    else:
                        raise AssertionError(f"Player {uid} could not move: {ack}")
                    if step % 10 == 0:
                        stamp = time.perf_counter()
                        await ws.send_json(dict(type="ping", stamp=stamp))
                        pong = await wait(i, "pong")
                        latencies.append((time.perf_counter() - pong["stamp"]) * 1000)
                    await asyncio.sleep(0.11)
                while (await wait(i, "finish"))["id"] != uid:
                    pass
                assert room.players[uid].pos in maze["exits"]
                assert room.players[uid].steps == len(path) - 1
                all_finish.append(uid)

            start = time.perf_counter()
            await asyncio.gather(*(racer(i, ws, uid) for i, (ws, uid) in enumerate(clients)))
            elapsed = time.perf_counter() - start
            await asyncio.sleep(0.2)
            with app["service"].store.connect() as db:
                results = db.execute(
                    "SELECT COUNT(*) FROM results WHERE ms IS NOT NULL"
                ).fetchone()[0]
            assert results == count, (results, count)
            measured = dict(
                players=count,
                finished=len(all_finish),
                persisted_results=results,
                maze=[maze["rows"], maze["cols"]],
                steps_per_player=len(path) - 1,
                accepted_moves=app["service"].stats["accepted_moves"],
                elapsed_s=round(elapsed, 2),
                rtt_samples=len(latencies),
                rtt_p50_ms=round(statistics.median(latencies), 2),
                rtt_p95_ms=round(sorted(latencies)[int(len(latencies) * 0.95)], 2),
                scope="100 real WebSocket clients, one local server; no WAN simulation",
            )
            print(json.dumps(measured, indent=2))
            if report:
                Path(report).parent.mkdir(parents=True, exist_ok=True)
                Path(report).write_text(json.dumps(measured, indent=2) + "\n")
            await asyncio.gather(*(ws.close() for ws in sockets))
            await asyncio.gather(*tasks)
        await runner.cleanup()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--players", type=int, default=100)
    parser.add_argument("--report")
    args = parser.parse_args()
    if not 1 <= args.players <= 100:
        parser.error("players must be 1..100")
    asyncio.run(main(args.players, args.report))
