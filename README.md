# Maze Rift · 迷宫裂隙

随机地图上的多人竞速游戏，也是一个可以看见搜索过程的算法工坊。

这份课程项目从“用栈和队列找到出口”出发，把同一套 C++ 迷宫模型接到可玩的浏览器界面和联机服务上。你可以独自探索、邀请朋友同场竞速，也可以暂停脚步，观察 DFS、BFS、A* 为什么走向不同的方向。

![像素主菜单](docs/screenshots/home.jpg)

## 玩起来

需要 **CMake ≥ 3.20、C++17 编译器、Python ≥ 3.12**。前端没有构建步骤。

```bash
git clone --branch codex/pixel-maze https://github.com/2003SINGER/maze-rift.git
cd maze-rift
bash scripts/run.sh
```

打开 **http://127.0.0.1:8765**。

- **单人闯关**：选地图尺寸，倒计时后用 WASD、方向键或触屏方向按钮移动，走到绿色门。按「再来一局」重试同一张地图，回主菜单可以换图。单人也需要启动本地服务。
- **联机竞速**：创建房间或快速匹配。把邀请链接发给能访问该服务的朋友，所有人准备后由房主开始。
- **算法工坊**：用相同种子生成地图，选择起终点和算法，观察蓝色搜索轨迹与金色路线。

![单人闯关](docs/screenshots/race.jpg)

[双人同场](docs/screenshots/duo.jpg) · [窄屏操控](docs/screenshots/mobile.jpg) · [联机大厅](docs/screenshots/lobby.jpg)

本次开发分支为 `codex/pixel-maze`，沿用 `codex/final-audit` 的服务协议和数据格式。


Windows 推荐在 WSL2 中使用相同命令。运行时终端按 **Ctrl+C** 停止服务。VS Code 请直接打开本项目目录，选择任务“Maze Rift: 运行游戏”；它使用独立 `.vscode` 配置。

与其他设备在同一局域网玩：

```bash
bash scripts/run.sh --host 0.0.0.0
```

朋友访问 `http://你的局域网IP:8765`，不要发 `127.0.0.1`。互联网、HTTPS 和语音部署见 [部署说明](docs/deployment.md)。

## 已实现

- 随机 DFS 生成，可复现种子、奇数行列自定义、环路、多出入口。
- C++ 栈式 DFS、队列 BFS、曼哈顿启发式 A*；简单路径回溯枚举、数量与长度分析。
- 算法工坊：逐格动画、暂停、调速、路径切换、墙壁编辑、文本导入/导出。
- 键盘与触屏操作、平滑渲染、步数、计时、分数、胜利判定。
- WebSocket 房间、快速匹配、邀请、准备、倒计时、实时排名、观战、再赛。
- 服务端校验方向、墙壁、频率和序号；SQLite 保存访客身份、比赛配置和战绩。
- 房间文字聊天与 WebRTC 小队语音；最多 25 个语音小队，每队 8 人。

![算法工坊](docs/screenshots/workshop.jpg)

全路径枚举的最坏复杂度是指数级。达到 **1000 条路径 / 100000 次扩展**时会明确标记“未枚举完”，此时最短/最长只指已发现路径；BFS / A* 的最短路径功能仍可独立使用。

## 验证到什么程度

| 检查 | 当前证据 |
|---|---|
| 算法核心 | 300 个种子/环路组合，2700 对出入口；BFS 与 A* 长度一致，路径合法，文件往返一致 |
| 服务与存储 | 单元/集成测试覆盖双玩家、权限、限速、墙壁、重复序号、聊天、语音信令、断线清理、数据库重开 |
| 百人同场 | **100 个真实 WebSocket 客户端全部完赛，4600 次有效移动，100 条数据库记录** |
| 同机延迟 | 最终移动确认协议下 500 个消息往返样本：p50 **3.53 ms**，p95 **24.77 ms**；[原始测试结果](docs/load-test.json) |
| 浏览器 | 实际界面、搜索动画和操作验收见 [验收记录](docs/testing.md) |

百人结果是单机上的真实网络协议压力测试，尚不能代表百台设备或公网条件。[课程要求对应表](docs/assessment.md) 逐项说明功能与证据；10 分是目标档位，最终评分由老师决定。

## 从哪里开始改

```text
core/                 C++ 迷宫模型、生成、搜索、C ABI、命令行
server/native.py      ctypes 桥接；集中处理 C++ 内存归还
server/game.py        玩家、房间、移动、计分、排名
server/app.py         HTTP / WebSocket、协议分发、20 Hz 同步
server/storage.py     SQLite 身份 / 配置 / 战绩
web/scene.js          像素夜景、字标与骑士绘制
web/renderer.js       Canvas 地图和插值动画
web/app.js            页面交互、输入、搜索回放
web/voice.js          WebRTC 语音与连接生命周期
examples/             文件输入与异常地图
tests/                C++ 不变量与联机集成测试
scripts/              启动、百人负载测试
docs/                 结构、协议、验收、部署、课程/AI 说明
```

想改算法，从 `core/include/maze.hpp` 开始；想加玩法，从 `server/game.py` 开始；想改视觉，从 `web/scene.js          像素夜景、字标与骑士绘制
web/renderer.js` 和 `web/style.css` 开始。详见 [架构与数据流](docs/architecture.md) 和 [协作指南](CONTRIBUTING.md)。

## 运行检查

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Debug
cmake --build build
ctest --test-dir build --output-on-failure
.venv/bin/python -m unittest discover -s tests -p 'test_*.py' -v
.venv/bin/python -m scripts.load_test --players 100
./build/maze_cli examples/loop.txt bfs
```

CI 在 Linux 和 macOS 检查算法与服务。首次运行依赖安装需要网络，之后可以离线启动。

打包当前提交：`bash scripts/package.sh`，产物在 `dist/maze-rift-v0.1.0.zip`，只包含 Git 已跟踪源码、文档与截图。交课程前按教师要求重命名，补学号和本人审阅说明。

## 参考与协作透明度

参考 [PathFinding.js](https://github.com/qiao/PathFinding.js) 的地图/搜索职责分离与算法可视化思路，以及 [raylib-game-template](https://github.com/raysan5/raylib-game-template) 的玩法说明、截图和许可展示结构；本项目未复制其实现，也未引入这两个项目作为运行依赖。

初版由用户提出方向和课程目标，Codex 生成实现、测试和文档。后续人工审阅与独立协作请记录在 [AI 使用说明](docs/ai-assistance.md)，不把 AI 生成代码计为作者已独立掌握。源码使用 [MIT 许可证](LICENSE)。
