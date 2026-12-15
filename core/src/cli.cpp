#include "maze.hpp"
#include <fstream>
#include <iostream>
#include <sstream>
int main(int argc, char **argv) {
    try {
        if (argc < 2) {
            std::cerr << "Usage: maze_cli FILE [bfs|dfs|astar|all]\n";
            return 1;
        }
        std::ifstream file(argv[1]);
        if (!file)
            throw std::runtime_error("Cannot read maze file");
        std::ostringstream text;
        text << file.rdbuf();
        auto m = rift::Maze::parse(text.str());
        std::string algo = argc > 2 ? argv[2] : "bfs";
        if (algo == "all")
            std::cout << rift::all_paths(m, m.starts()[0], m.goals()[0]).json() << '\n';
        else {
            auto s = rift::solve(m, m.starts()[0], m.goals()[0], algo);
            auto display = m.text();
            for (int id : s.route()) {
                auto index = id + id / m.width();
                if (display[index] == '0')
                    display[index] = '*';
            }
            std::cout << display << s.json() << '\n';
            if (s.route().empty())
                return 2;
        }
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
