#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace rift {
// A cell is a graph vertex. Its index is row * cols + column.
struct Maze {
    int rows = 0, cols = 0;
    std::vector<unsigned char> cells; // 0 = passage, 1 = wall
    std::vector<int> entrances, exits;
    bool open(int id) const;
    std::vector<int> neighbors(int id) const;
    std::string text() const;
    std::string json() const;
    static Maze parse(const std::string &text);
    static Maze generate(int rows, int cols, std::uint32_t seed, int braid = 0, int gates = 1);
};
struct Search {
    std::vector<int> path, visited;
    std::string json() const;
};
Search solve(const Maze &, int start, int goal, const std::string &algorithm);
struct Paths {
    std::vector<std::vector<int>> paths;
    std::uint64_t expanded = 0;
    bool complete = true;
    std::string json() const;
};
// Enumerates SIMPLE paths: a vertex may occur at most once in a path.
// Resource limits are explicit; complete=false must never be presented as all paths.
Paths all_paths(const Maze &, int start, int goal, int max_paths = 1000,
                std::uint64_t max_expansions = 100000);
} // namespace rift
