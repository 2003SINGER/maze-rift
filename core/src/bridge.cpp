#include "maze.hpp"
#include <cstring>
#include <exception>
#include <string>

namespace {
char *copy(const std::string &text) {
    auto *p = new char[text.size() + 1];
    std::memcpy(p, text.c_str(), text.size() + 1);
    return p;
}
template <class F> char *protect(F operation) {
    try {
        return copy(operation());
    } catch (const std::exception &e) {
        std::string message = e.what();
        for (char &c : message)
            if (c == '"' || c == '\\' || c < 32)
                c = ' ';
        return copy("{\"error\":\"" + message + "\"}");
    }
}
} // namespace
// Each result is owned by the caller and freed via maze_free; no shared scratch buffer.
extern "C" {
char *maze_generate(int rows, int cols, unsigned seed, int braid, int gates) {
    return protect([&] { return rift::Maze::generate(rows, cols, seed, braid, gates).json(); });
}
char *maze_parse(const char *text) {
    return protect([&] { return rift::Maze::parse(text).json(); });
}
char *maze_solve(const char *text, int start, int goal, const char *algorithm) {
    return protect(
        [&] { return rift::solve(rift::Maze::parse(text), start, goal, algorithm).json(); });
}
char *maze_paths(const char *text, int start, int goal, int limit) {
    return protect(
        [&] { return rift::all_paths(rift::Maze::parse(text), start, goal, limit).json(); });
}
void maze_free(char *text) {
    delete[] text;
}
}
