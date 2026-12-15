#include "maze.hpp"
#include <algorithm>
#include <cstdlib>
#include <functional>
#include <queue>
#include <stdexcept>
#include <utility>

namespace rift {
namespace {
void endpoints(const Maze &m, int start, int goal) {
    if (!m.open(start) || !m.open(goal))
        throw std::invalid_argument("Endpoint is outside the maze or inside a wall");
}

// The frontier decides discovery order. Each search owns just one frontier.
class DepthFirst {
    std::vector<int> stack;

public:
    static constexpr bool relax = false;
    bool empty() const { return stack.empty(); }
    void push(int id, int) { stack.push_back(id); }
    int pop() {
        int id = stack.back();
        stack.pop_back();
        return id;
    }
};

class BreadthFirst {
    std::queue<int> queue;

public:
    static constexpr bool relax = false;
    bool empty() const { return queue.empty(); }
    void push(int id, int) { queue.push(id); }
    int pop() {
        int id = queue.front();
        queue.pop();
        return id;
    }
};

class AStar {
    using Item = std::pair<int, int>;
    std::priority_queue<Item, std::vector<Item>, std::greater<Item>> heap;
    int width, goal;

public:
    static constexpr bool relax = true;
    AStar(int width, int goal) : width(width), goal(goal) {}
    bool empty() const { return heap.empty(); }
    void push(int id, int distance) {
        int h = std::abs(id / width - goal / width) + std::abs(id % width - goal % width);
        heap.emplace(distance + h, id);
    }
    int pop() {
        int id = heap.top().second;
        heap.pop();
        return id;
    }
};

} // namespace

class SearchSession {
    const Maze &maze;
    int start, goal;
    std::vector<int> parent, distance;
    std::vector<bool> closed;

    std::vector<int> route() const {
        std::vector<int> path;
        for (int id = goal; id != start; id = parent[id])
            path.push_back(id);
        path.push_back(start);
        std::reverse(path.begin(), path.end());
        return path;
    }

public:
    SearchSession(const Maze &maze, int start, int goal)
        : maze(maze), start(start), goal(goal), parent(maze.size(), -1),
          distance(maze.size(), 0), closed(maze.size(), false) {}

    template <class Frontier> Search run(Frontier frontier) {
        Search result;
        parent[start] = start;
        frontier.push(start, 0);
        while (!frontier.empty()) {
            int id = frontier.pop();
            if (closed[id])
                continue;
            closed[id] = true;
            result.visited.push_back(id);
            if (id == goal) {
                result.path = route();
                break;
            }
            for (int next : maze.neighbors(id)) {
                if (closed[next])
                    continue;
                // Only A* may improve a discovered vertex before it is closed.
                if (parent[next] != -1) {
                    if constexpr (!Frontier::relax)
                        continue;
                    if (distance[id] + 1 >= distance[next])
                        continue;
                }
                parent[next] = id;
                distance[next] = distance[id] + 1;
                frontier.push(next, distance[next]);
            }
        }
        return result;
    }
};

class PathEnumerator {
    struct Frame {
        int id;
        std::vector<int> next;
        std::size_t cursor = 0;
    };
    const Maze &m;
    Paths result;
    std::vector<bool> seen;
    std::vector<int> path;
    std::vector<Frame> stack;

    void push(int id) {
        seen[id] = true;
        path.push_back(id);
        stack.push_back({id, m.neighbors(id), 0});
        ++result.expanded;
    }

public:
    explicit PathEnumerator(const Maze &maze) : m(maze), seen(maze.size(), false) {}

    Paths run(int start, int goal, int max_paths, std::uint64_t max_expansions) {
        push(start);
        while (!stack.empty()) {
            auto &frame = stack.back();
            if (frame.id == goal) {
                result.paths.push_back(path);
                frame.cursor = frame.next.size();
            }
            if (frame.cursor == frame.next.size()) {
                // Unlike solve's global closed set, seen belongs ONLY to this path.
                // Unmark on rollback so another branch may legitimately reuse a cell.
                seen[frame.id] = false;
                stack.pop_back();
                path.pop_back();
                continue;
            }
            int next = frame.next[frame.cursor++];
            if (seen[next])
                continue;
            if (result.paths.size() >= static_cast<std::size_t>(max_paths) ||
                result.expanded >= max_expansions) {
                // Never silently turn a bounded prefix into an exact path count.
                result.complete = false;
                break;
            }
            push(next);
        }
        std::sort(result.paths.begin(), result.paths.end(),
                  [](const auto &a, const auto &b) { return a.size() < b.size(); });
        return std::move(result);
    }
};

Search solve(const Maze &m, int start, int goal, const std::string &algorithm) {
    endpoints(m, start, goal);
    SearchSession session(m, start, goal);
    if (algorithm == "dfs")
        return session.run(DepthFirst{});
    if (algorithm == "bfs")
        return session.run(BreadthFirst{});
    if (algorithm == "astar")
        return session.run(AStar(m.width(), goal));
    throw std::invalid_argument("Unknown algorithm");
}

Paths all_paths(const Maze &m, int start, int goal, int max_paths, std::uint64_t max_expansions) {
    endpoints(m, start, goal);
    if (max_paths < 1 || max_paths > 1000 || max_expansions < 1 || max_expansions > 100000)
        throw std::invalid_argument("Invalid enumeration budget");
    return PathEnumerator(m).run(start, goal, max_paths, max_expansions);
}
} // namespace rift
