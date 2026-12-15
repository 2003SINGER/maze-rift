#include "maze.hpp"
#include <algorithm>
#include <array>
#include <random>
#include <stdexcept>
#include <utility>

namespace rift {
class Maze::Generator {
    Maze m;
    std::mt19937 rng;

    void carve() {
        const int rows = m.height(), cols = m.width();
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
    }

    void addCycles(int braid) {
        const int rows = m.height(), cols = m.width();
        // Add cycles by opening walls between two already-connected corridor cells.
        for (int r = 1; r < rows - 1; ++r)
            for (int c = 1; c < cols - 1; ++c) {
                int id = r * cols + c;
                bool connector = (r % 2 == 1 && c % 2 == 0) || (r % 2 == 0 && c % 2 == 1);
                if (connector && m.cells[id] && static_cast<int>(rng() % 100) < braid)
                    m.cells[id] = 0;
            }
    }

    void placeGates(int gates) {
        const int rows = m.height(), cols = m.width();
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
    }

public:
    explicit Generator(std::uint32_t seed) : rng(seed) {}

    Maze build(int rows, int cols, int braid, int gates) {
        m.rows = rows;
        m.cols = cols;
        m.cells.assign(rows * cols, 1);
        carve();
        addCycles(braid);
        placeGates(gates);
        return std::move(m);
    }
};

Maze Maze::generate(int rows, int cols, std::uint32_t seed, int braid, int gates) {
    if (rows < 5 || cols < 5 || rows > 61 || cols > 61 || rows % 2 == 0 || cols % 2 == 0)
        throw std::invalid_argument("Generated dimensions must be odd numbers between 5 and 61");
    if (braid < 0 || braid > 100 || gates < 1 || gates > 4 || gates > (cols - 1) / 2)
        throw std::invalid_argument("Invalid braid percentage or gate count");
    return Generator(seed).build(rows, cols, braid, gates);
}
} // namespace rift
