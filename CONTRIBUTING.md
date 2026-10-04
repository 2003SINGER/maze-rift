# 一起把迷宫做下去

先跑起来，再读 `docs/architecture.md`，最后只进入要改的模块。首版由 AI 实现，人工协作可以从一个小而能验证的任务开始。

| 想做什么 | 从这里读 | 一个独立的小任务 |
|---|---|---|
| 学算法 | core/include/maze.hpp，core/src/maze.cpp | 加 Prim 生成器，证明连通性并对比迷宫形态 |
| 改游戏 | server/game.py | 给训练场加限次数提示，保持竞速成绩规则清晰 |
| 改界面 | web/style.css，web/renderer.js | 调整颜色与镜头，保留手机方向按钮 |
| 改联机 | server/app.py，docs/protocol.md | 重连后恢复参赛；先定义 token / 房间 / 超时行为 |
| 改持久化 | server/storage.py | 分地图规模保存历史榜，不把小图分数与大图混比 |
| 做交付 | docs/assessment.md，docs/ai-assistance.md | 录自己的试玩与解释视频，补人工审阅记录 |

分支名建议 `codex/主题` 或自己的 feature 分支，每次提交只围绕一个可验证的改动。C++ 命名保持 `Maze / Search` 类名和 snake_case 函数；Python 保持 dataclass + 清楚的状态所有权；JS 模块负责一个具体功能。跨模块字段变化先更新协议，再同时改收发两端。

改变生成/搜索：跑 CTest。改变移动/房间/存储：跑 Python 测试。改变广播：再跑百人负载测试。改变界面：实际点击、键盘操作、窄屏验收并检查控制台。改变语音：使用 `http://127.0.0.1:8765/tests/voice.html` 两页合成音轨自检，再用有权限的真实麦克风跨设备试听。

不要把生成报告、原始对话、学校课件、身份 token、SQLite 或个人路径提交到公开仓库。截图和匿名测量结果可以提交。老师要求的 AI 说明用简短事实记录，不需要发布整个对话历史。
