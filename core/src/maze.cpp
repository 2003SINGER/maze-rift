#include "maze.hpp"
#include <algorithm>
#include <array>
#include <functional>
#include <limits>
#include <queue>
#include <random>
#include <sstream>
#include <stdexcept>
#include <utility>

namespace rift {
namespace {
std::string array(const std::vector<int> &values) {
    std::ostringstream out;
    out << '[';
    for (std::size_t i = 0; i < values.size(); ++i) {
        if (i)
            out << ',';
        out << values[i];
    }
    out << ']';
    return out.str();
}
void endpoints(const Maze &m, int start, int goal) {
    if (!m.open(start) || !m.open(goal))
        throw std::invalid_argument("Endpoint is outside the maze or inside a wall");
}
} // namespace
bool Maze::open(int id) const {
    return id >= 0 && id < rows * cols && cells[id] == 0;
}
std::vector<int> Maze::neighbors(int id) const {
    std::vector<int> out;
    if (!open(id))
        return out;
    int r = id / cols, c = id % cols;
    for (auto [dr, dc] : std::array<std::pair<int, int>, 4>{{{-1, 0}, {0, 1}, {1, 0}, {0, -1}}}) {
        int nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && open(nr * cols + nc))
            out.push_back(nr * cols + nc);
    }
    return out;
}
std::string Maze::text() const {
    std::string out;
    for (int i = 0; i < rows * cols; ++i) {
        char ch = cells[i] ? '1' : '0';
        if (std::find(entrances.begin(), entrances.end(), i) != entrances.end())
            ch = 'S';
        if (std::find(exits.begin(), exits.end(), i) != exits.end())
            ch = 'E';
        out += ch;
        if (i % cols == cols - 1)
            out += '\n';
    }
    return out;
}
std::string Maze::json() const {
    std::vector<int> integers(cells.begin(), cells.end());
    return "{\"rows\":" + std::to_string(rows) + ",\"cols\":" + std::to_string(cols) +
           ",\"cells\":" + array(integers) + ",\"entrances\":" + array(entrances) +
           ",\"exits\":" + array(exits) + '}';
}
Maze Maze::parse(const std::string &text) {
    if (text.size() > 20000)
        throw std::invalid_argument("Maze text is too large");
    Maze m;
    std::istringstream input(text);
    std::string line;
    while (std::getline(input, line)) {
        std::string row;
        for (char ch : line) {
            if (ch == ' ' || ch == '\t' || ch == '\r')
                continue;
            if (ch != '0' && ch != '1' && ch != 'S' && ch != 'E')
                throw std::invalid_argument("Use only 0, 1, S and E");
            row += ch;
        }
        if (row.empty())
            continue;
        if (!m.cols)
            m.cols = static_cast<int>(row.size());
        if (row.size() != static_cast<std::size_t>(m.cols))
            throw std::invalid_argument("All rows must have equal width");
        for (char ch : row) {
            int id = static_cast<int>(m.cells.size());
            if (ch == 'S')
                m.entrances.push_back(id);
            if (ch == 'E')
                m.exits.push_back(id);
            m.cells.push_back(ch == '1');
        }
        ++m.rows;
    }
    if (m.rows < 1 || m.rows > 61 || m.cols < 1 || m.cols > 61)
        throw std::invalid_argument("Dimensions must be between 1 and 61");
    for (int i = 0; i < m.rows * m.cols && m.entrances.empty(); ++i)
        if (m.open(i))
            m.entrances.push_back(i);
    for (int i = m.rows * m.cols - 1; i >= 0 && m.exits.empty(); --i)
        if (m.open(i))
            m.exits.push_back(i);
    if (m.entrances.empty())
        throw std::invalid_argument("Maze has no passages");
    return m;
}
Maze Maze::generate(int rows, int cols, std::uint32_t seed, int braid, int gates) {
    if (rows < 5 || cols < 5 || rows > 61 || cols > 61 || rows % 2 == 0 || cols % 2 == 0)
        throw std::invalid_argument("Generated dimensions must be odd numbers between 5 and 61");
    if (braid < 0 || braid > 100 || gates < 1 || gates > 4 || gates > (cols - 1) / 2)
        throw std::invalid_argument("Invalid braid percentage or gate count");
    Maze m;
    m.rows = rows;
    m.cols = cols;
    m.cells.assign(rows * cols, 1);
    std::mt19937 rng(seed);
    std::vector<int> stack{cols + 1};
    m.cells[cols + 1] = 0;
    // Iterative randomized DFS avoids call-stack overflow even on large mazes.
    while (!stack.empty()) {
        int id = stack.back(), r = id / cols, c = id % cols;
        std::vector<int> candidates;
        for (auto [dr, dc] :
             std::array<std::pair<int, int>, 4>{{{-2, 0}, {0, 2}, {2, 0}, {0, -2}}}) {
            int nr = r + dr, nc = c + dc;
            if (nr > 0 && nr < rows - 1 && nc > 0 && nc < cols - 1 && m.cells[nr * cols + nc])
                candidates.push_back(nr * cols + nc);
        }
        if (candidates.empty()) {
            stack.pop_back();
            continue;
        }
        int next = candidates[rng() % candidates.size()];
        m.cells[(id + next) / 2] = 0;
        m.cells[next] = 0;
        stack.push_back(next);
    }
    // Add cycles by opening walls between two already-connected corridor cells.
    for (int r = 1; r < rows - 1; ++r)
        for (int c = 1; c < cols - 1; ++c) {
            int id = r * cols + c;
            bool connector = (r % 2 == 1 && c % 2 == 0) || (r % 2 == 0 && c % 2 == 1);
            if (connector && m.cells[id] && static_cast<int>(rng() % 100) < braid)
                m.cells[id] = 0;
        }
    std::vector<int> columns;
    for (int c = 1; c < cols - 1; c += 2)
        columns.push_back(c);
    std::shuffle(columns.begin(), columns.end(), rng);
    for (int i = 0; i < gates; ++i) {
        m.entrances.push_back(columns[i]);
        m.cells[columns[i]] = 0;
    }
    std::shuffle(columns.begin(), columns.end(), rng);
    for (int i = 0; i < gates; ++i) {
        int id = (rows - 1) * cols + columns[i];
        m.exits.push_back(id);
        m.cells[id] = 0;
    }
    std::sort(m.entrances.begin(), m.entrances.end());
    std::sort(m.exits.begin(), m.exits.end());
    return m;
}
Search solve(const Maze &m, int start, int goal, const std::string &algorithm) {
    endpoints(m, start, goal);
    if (algorithm != "bfs" && algorithm != "dfs" && algorithm != "astar")
        throw std::invalid_argument("Unknown algorithm");
    Search result;
    std::vector<int> parent(m.rows * m.cols, -1),
        dist(m.rows * m.cols, std::numeric_limits<int>::max());
    std::vector<bool> closed(m.rows * m.cols, false);
    parent[start] = start;
    dist[start] = 0;
    std::vector<int> stack{start};
    std::queue<int> queue;
    queue.push(start);
    using Item = std::pair<int, int>;
    std::priority_queue<Item, std::vector<Item>, std::greater<Item>> heap;
    heap.push({0, start});
    while (algorithm == "dfs"   ? !stack.empty()
           : algorithm == "bfs" ? !queue.empty()
                                : !heap.empty()) {
        int id;
        if (algorithm == "dfs") {
            id = stack.back();
            stack.pop_back();
        } else if (algorithm == "bfs") {
            id = queue.front();
            queue.pop();
        } else {
            id = heap.top().second;
            heap.pop();
        }
        if (closed[id])
            continue;
        closed[id] = true;
        result.visited.push_back(id);
        if (id == goal)
            break;
        for (int next : m.neighbors(id)) {
            if (closed[next])
                continue;
            if (algorithm == "astar") {
                if (dist[id] + 1 >= dist[next])
                    continue;
                dist[next] = dist[id] + 1;
                parent[next] = id;
                int h = std::abs(next / m.cols - goal / m.cols) +
                        std::abs(next % m.cols - goal % m.cols);
                // Manhattan h is consistent on unit-cost four-neighbor edges.
                // Thus a closed vertex never needs reopening; stale heap entries
                // are discarded above, and the first closed goal is optimal.
                heap.push({dist[next] + h, next});
            } else if (parent[next] == -1) {
                // Mark discovery when inserting, not when popping: in BFS this
                // preserves the first (shortest) predecessor and avoids duplicates.
                parent[next] = id;
                dist[next] = dist[id] + 1;
                if (algorithm == "dfs")
                    stack.push_back(next);
                else
                    queue.push(next);
            }
        }
    }
    if (closed[goal]) {
        for (int id = goal;; id = parent[id]) {
            result.path.push_back(id);
            if (id == start)
                break;
        }
        std::reverse(result.path.begin(), result.path.end());
    }
    return result;
}
std::string Search::json() const {
    return "{\"path\":" + array(path) + ",\"visited\":" + array(visited) + '}';
}
Paths all_paths(const Maze &m, int start, int goal, int max_paths, std::uint64_t max_expansions) {
    endpoints(m, start, goal);
    if (max_paths < 1 || max_paths > 1000 || max_expansions < 1 || max_expansions > 100000)
        throw std::invalid_argument("Invalid enumeration budget");
    Paths result;
    std::vector<bool> seen(m.rows * m.cols, false);
    std::vector<int> path;
    // Explicit backtracking frames avoid recursive depth depending on user input.
    struct Frame {
        int id;
        std::vector<int> next;
        std::size_t cursor = 0;
    };
    std::vector<Frame> stack;
    auto push = [&](int id) {
        seen[id] = true;
        path.push_back(id);
        stack.push_back({id, m.neighbors(id), 0});
        ++result.expanded;
    };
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
    return result;
}
std::string Paths::json() const {
    std::string out = "{\"complete\":" + std::string(complete ? "true" : "false") +
                      ",\"expanded\":" + std::to_string(expanded) + ",\"paths\":[";
    for (std::size_t i = 0; i < paths.size(); ++i) {
        if (i)
            out += ',';
        out += array(paths[i]);
    }
    return out + "]}";
}
} // namespace rift
