# 架构与数据流

## 一条输入怎样变成一次移动

```mermaid
flowchart LR
  K[键盘 / 触屏] --> C[web/app.js]
  C -->|move: direction + seq| S[server/app.py]
  S --> G[Room.move]
  G -->|20 Hz state| C
  C --> R[renderer.js Canvas]
  G -->|完赛| DB[storage.py / SQLite]
  N[C++ core] -->|地图与最短路径| G
  C -->|HTTP 算法工坊| N
```

客户端发送移动意图，不发送可被信任的坐标、计时或分数。`Room` 拥有游戏状态，检查比赛阶段、序号、移动间隔、边界和墙壁，再更新玩家状态。所有玩家从同一入口开始；到达任意出口即完赛。实时排名使用到最近出口的 BFS 距离，完赛者按服务端用时排序。

`Service` 的房间状态只在同一个 asyncio 事件循环上修改。网络并发使用异步 I/O；C++ 生成/搜索和数据库操作通过 `asyncio.to_thread` 交给线程池，避免阻塞收包。C++ 返回独立分配的内存，不使用共享输出缓冲区；Python 必须在 `finally` 中调用 `maze_free`。

加入、准备、语音频道等状态变化只标记房间为 dirty，由同一 20Hz ticker 合并广播最新快照；移动也在该边界同步。这样百人同时准备不会触发 100 次完整名单的全房广播。聊天、完赛、语音信令仍是及时发送的独立事件。断开的连接跳过发送，未加入语音的玩家离开时不发 voice_left，减少集中退出时的无效流量。

## 从一张图到一条路线

1. `Maze::parse` 校验文本，或由 `Maze::generate` 调用内部的 `Generator`，依次挖通路、开环、放出入口。格子和出入口只允许构造阶段写入。
2. `solve` 在入口选择搜索策略。每个 `SearchSession` 借用一张只读地图，独立持有前驱、距离和已确定标记。模板方法 `run` 只实例化本次需要的容器。DFS 后进先出，BFS 先进先出，A* 按已走距离加曼哈顿距离出队，允许更新尚未确定的点。
3. `PathEnumerator` 单独维护回溯栈，退栈时撤销当前路径的访问标记。若照搬单路径搜索的全局访问标记，后续路径就无法经过共用路段。达到预算时检查 `isComplete()`。
4. C++ 调用者通过 `starts()/goals()`、`route()/expansionOrder()`、`routes()/isComplete()` 读取结果，原先直接读写字段的代码需要迁移。C ABI 与 JSON 键不变。

单人模式沿用私密房间，客户端依次发送 create、收到 joined 后发送 ready 和 start。重开仍由服务端重置位置和计分，浏览器清空轨迹。同场玩家状态归 Room 管理，C++ 不保存跨局可变状态。

## 核心模型

```mermaid
classDiagram
  class Maze {
    int rows
    int cols
    vector cells
    vector entrances
    vector exits
    generate()
    parse()
    neighbors()
  }
  class Search {
    vector path
    vector visited
  }
  class Room {
    maze
    players
    phase
    distance
    move()
    snapshot()
  }
  class Player {
    id
    pos
    steps
    seq
    finish_ms
  }
  Generator --> Maze : build
  SearchSession --> Maze : neighbors
  SearchSession --> Search : run
  PathEnumerator --> Maze : neighbors
  PathEnumerator --> Paths : run
  Room --> Maze : uses grid
  Room o-- Player
```

格子编号为 `row * cols + column`，四邻接、单位边权。随机 DFS 在奇数坐标之间打通隔墙，得到连通生成树；可选 braid 打开额外隔墙引入环路。出入口在上下边界随机选取、排序。相同种子在相同构建环境下复现同一地图，不承诺跨不同 C++ 标准库的 `std::shuffle` 字节一致性。

| 算法 | 数据结构 | 保证 / 复杂度 |
|---|---|---|
| 生成 | 显式栈，二维网格，mt19937 | 连通；O(V)，O(V) 空间 |
| DFS | 栈，父节点，访问标记 | 可行路径；O(V+E)，O(V) 空间 |
| BFS | 队列，父节点 | 无权图最短路径；O(V+E)，O(V) 空间 |
| A* | 最小优先队列，g 值，曼哈顿距离 | 四邻接最短路径；O((V+E) log V) |
| 全路径 | 显式回溯帧，当前路径，访问标记 | 简单路径穷举；最坏指数级，受显式预算约束 |

竞速没有“自动寻路”按钮，以免把比赛变成算法自动驾驶。工坊可对任意入口/出口组合独立求解，导入地图也使用相同 C++ 模型。

## 比赛状态

`waiting → starting（保存配置）→ countdown → running → finished → waiting`。

房主检查全员准备，记录比赛配置后倒计时；全部参赛者完赛或 300 秒到时结束。后加入者观战。离开房间会移除玩家，房主离开则转交所有权，空房间销毁。断线不会自动恢复参赛位置，重新加入正在进行的房间时观战。

计分：`max(1, 10000 - 用时毫秒/100 - max(0,步数-最短步数)*15)`。分数用于个人历史展示；竞速名次按完赛时间决定。分数受地图难度影响，当前历史榜是最高单场分榜，不能视作跨地图公平竞技积分。

数据库是比赛记录的唯一持久化来源；活动房间存内存。服务重启不会恢复未结束比赛。访客 token 用 SHA-256 保存，名字可修改；这不是完整账户系统。

语音使用小队 WebRTC mesh。游戏服务负责校验房间/频道并转发 SDP/ICE，媒体直接流向队友；每小队 8 人限制避免百人全连接的带宽与 CPU 问题。25 个小队允许百人场内分组通话。跨 NAT 需要 STUN / TURN，HTTPS 是浏览器麦克风权限的前提。
