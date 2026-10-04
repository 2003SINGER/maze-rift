#include "maze.hpp"
#include <iostream>
#include <set>
#include <stdexcept>
#define CHECK(condition)                                                                           \
    do {                                                                                           \
        if (!(condition))                                                                          \
            throw std::runtime_error(#condition);                                                  \
    } while (false)
void valid_path(const rift::Maze &m, const std::vector<int> &path, int s, int e) {
    CHECK(!path.empty());
    CHECK(path.front() == s);
    CHECK(path.back() == e);
    std::set<int> seen;
    for (std::size_t i = 0; i < path.size(); ++i) {
        CHECK(m.open(path[i]));
        CHECK(seen.insert(path[i]).second);
        if (i) {
            int a = path[i - 1], b = path[i];
            CHECK(std::abs(a / m.cols - b / m.cols) + std::abs(a % m.cols - b % m.cols) == 1);
        }
    }
}
int main() {
    try {
        for (unsigned seed = 0; seed < 100; ++seed)
            for (int braid : {0, 12, 50}) {
                auto m = rift::Maze::generate(21, 31, seed, braid, 3);
                CHECK(m.json() == rift::Maze::generate(21, 31, seed, braid, 3).json());
                CHECK(rift::Maze::parse(m.text()).json() == m.json());
                auto reach = rift::solve(m, m.entrances[0], m.exits[0], "bfs");
                for (int s : m.entrances)
                    for (int e : m.exits) {
                        auto bfs = rift::solve(m, s, e, "bfs"),
                             astar = rift::solve(m, s, e, "astar"),
                             dfs = rift::solve(m, s, e, "dfs");
                        valid_path(m, bfs.path, s, e);
                        valid_path(m, astar.path, s, e);
                        valid_path(m, dfs.path, s, e);
                        CHECK(bfs.path.size() == astar.path.size());
                    }
                if (!braid) {
                    auto p = rift::all_paths(m, m.entrances[0], m.exits[0]);
                    CHECK(p.complete);
                    CHECK(p.paths.size() == 1);
                }
            }
        auto loop = rift::Maze::parse("S00\n010\n00E\n");
        auto p = rift::all_paths(loop, 0, 8);
        CHECK(p.complete);
        CHECK(p.paths.size() == 2);
        for (auto &path : p.paths)
            valid_path(loop, path, 0, 8);
        CHECK(!rift::all_paths(loop, 0, 8, 1).complete);
        auto blocked = rift::Maze::parse("S1E\n");
        CHECK(rift::solve(blocked, 0, 2, "bfs").path.empty());
        CHECK(rift::all_paths(blocked, 0, 2).paths.empty());
        CHECK(rift::solve(loop, 0, 0, "astar").path.size() == 1);
        for (auto text : {"", "111", "S0\n00E", "SxE"}) {
            bool rejected = false;
            try {
                rift::Maze::parse(text);
            } catch (...) {
                rejected = true;
            }
            CHECK(rejected);
        }
        std::cout << "PASS: 300 seeded mazes, 2700 endpoint pairs, path enumeration and malformed "
                     "input\n";
    } catch (const std::exception &e) {
        std::cerr << "FAIL: " << e.what() << '\n';
        return 1;
    }
}
