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
            CHECK(std::abs(a / m.width() - b / m.width()) + std::abs(a % m.width() - b % m.width()) == 1);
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
                auto reach = rift::solve(m, m.starts()[0], m.goals()[0], "bfs");
                for (int s : m.starts())
                    for (int e : m.goals()) {
                        auto bfs = rift::solve(m, s, e, "bfs"),
                             astar = rift::solve(m, s, e, "astar"),
                             dfs = rift::solve(m, s, e, "dfs");
                        valid_path(m, bfs.route(), s, e);
                        valid_path(m, astar.route(), s, e);
                        valid_path(m, dfs.route(), s, e);
                        CHECK(bfs.route().size() == astar.route().size());
                    }
                if (!braid) {
                    auto p = rift::all_paths(m, m.starts()[0], m.goals()[0]);
                    CHECK(p.isComplete());
                    CHECK(p.routes().size() == 1);
                }
            }
        auto loop = rift::Maze::parse("S00\n010\n00E\n");
        auto original = loop.json();
        auto first = rift::solve(loop, 0, 8, "bfs");
        CHECK(first.route() == std::vector<int>({0, 1, 2, 5, 8}));
        CHECK(rift::solve(loop, 0, 8, "dfs").route() == std::vector<int>({0, 3, 6, 7, 8}));
        CHECK(rift::solve(loop, 0, 8, "astar").route().size() == first.route().size());
        CHECK(!rift::all_paths(loop, 0, 8, 10, 2).isComplete());
        CHECK(rift::solve(loop, 0, 8, "bfs").expansionOrder() == first.expansionOrder());
        CHECK(loop.json() == original);
        auto p = rift::all_paths(loop, 0, 8);
        CHECK(p.isComplete());
        CHECK(p.routes().size() == 2);
        for (auto &path : p.routes())
            valid_path(loop, path, 0, 8);
        CHECK(!rift::all_paths(loop, 0, 8, 1).isComplete());
        auto blocked = rift::Maze::parse("S1E\n");
        CHECK(rift::solve(blocked, 0, 2, "bfs").route().empty());
        CHECK(rift::all_paths(blocked, 0, 2).routes().empty());
        CHECK(rift::solve(loop, 0, 0, "astar").route().size() == 1);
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
