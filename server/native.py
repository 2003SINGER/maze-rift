"""The only Python/C++ boundary. All search and generation run in C++."""

import ctypes
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Core:
    def __init__(self):
        candidates = [
            ROOT / "build" / n
            for n in (
                "libmaze_core.dylib",
                "libmaze_core.so",
                "maze_core.dll",
                "Release/maze_core.dll",
            )
        ]
        path = next((p for p in candidates if p.exists()), None)
        if path is None:
            raise RuntimeError("Build first: cmake -S . -B build && cmake --build build")
        self.lib = ctypes.CDLL(str(path))
        for name, args in {
            "maze_generate": [
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_uint,
                ctypes.c_int,
                ctypes.c_int,
            ],
            "maze_parse": [ctypes.c_char_p],
            "maze_solve": [
                ctypes.c_char_p,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_char_p,
            ],
            "maze_paths": [ctypes.c_char_p, ctypes.c_int, ctypes.c_int, ctypes.c_int],
        }.items():
            fn = getattr(self.lib, name)
            fn.argtypes, fn.restype = args, ctypes.c_void_p
        self.lib.maze_free.argtypes = [ctypes.c_void_p]
        self.lib.maze_free.restype = None

    def call(self, name, *args):
        pointer = getattr(self.lib, name)(*(a.encode() if isinstance(a, str) else a for a in args))
        try:
            result = json.loads(ctypes.string_at(pointer).decode())
        finally:
            self.lib.maze_free(pointer)
        if "error" in result:
            raise ValueError(result["error"])
        return result

    def generate(self, rows=21, cols=31, seed=42, braid=8, gates=1):
        return self.call("maze_generate", rows, cols, seed, braid, gates)

    def parse(self, text):
        return self.call("maze_parse", text)

    def solve(self, maze, start, goal, algorithm="bfs"):
        return self.call("maze_solve", self.text(maze), start, goal, algorithm)

    def paths(self, maze, start, goal, limit=1000):
        return self.call("maze_paths", self.text(maze), start, goal, limit)

    @staticmethod
    def text(maze):
        chars = [str(v) for v in maze["cells"]]
        for i in maze["entrances"]:
            chars[i] = "S"
        for i in maze["exits"]:
            chars[i] = "E"
        width = maze["cols"]
        return "\n".join("".join(chars[i : i + width]) for i in range(0, len(chars), width))
