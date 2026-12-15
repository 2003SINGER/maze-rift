#include "maze.hpp"
#include <algorithm>
#include <array>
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
std::string Search::json() const {
    return "{\"path\":" + array(path) + ",\"visited\":" + array(visited) + '}';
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
