# 联机协议 v1

同一端口提供 HTTP 静态文件和 `/ws` WebSocket。消息是 UTF-8 JSON 对象，`type` 是消息类别。连接首先提交 `hello`；成功返回 `welcome`（用户 ID、访客 token）和 `lobby`。连接保活由 WebSocket ping/pong 完成，页面 `ping` 消息用于测量应用往返延迟。

| 客户端消息 | 字段 | 行为 |
|---|---|---|
| hello | name, token 可选 | 注册/恢复访客身份；同一身份最多一个活动连接 |
| create | rows/cols 或 size, seed, braid, gates, public | 创建独立房间 |
| match | 地图配置 | 找可加入的公开等待房间，否则创建 |
| join | code | 加入房间；已开赛则观战 |
| ready / start / restart / leave | 无 | 准备、房主开赛、结束后再赛、离开 |
| move | direction: up/right/down/left, seq | 服务端校验方向移动；seq 单场单调递增 |
| chat | text | 同房间广播，最多 200 字 |
| voice_join | channel: 1..25 | 加入小队，每队最多 8 人 |
| voice_leave | 无 | 退出语音，通知队友关闭连接 |
| signal | target, payload: description/candidate | 同小队 SDP / ICE 转发 |
| ping | stamp | 原样返回 pong，浏览器计算延迟 |
| lobby | 无 | 刷新公开房间列表 |

`joined` 带完整地图（尺寸、格子、出入口）；`state` 带房间状态、计时、排序后的玩家、坐标、步数、分数与语音小队。进行中每 50ms 广播一次。`finish` 通知个人完赛；`error` 返回当前操作失败原因。客户端不提交坐标或成绩。

合法 move 请求还返回 `move_ack {seq, accepted, pos, steps}`：坐标和步数均取自服务端。accepted=false 可能来自阶段、墙壁、限速或旧序号；自动客户端应按服务端实际确认推进，限速拒绝后等待再用新 seq 重试同一方向，不假设发送间隔等于网络到达间隔。手动客户端仍以 state 快照渲染，不需要预测成功。

限制：单帧 20KB、每连接每秒最多 40 条消息、有效移动间隔至少 80ms、最多 32 个房间 / 100 人每房 / 500 个活动身份。数值必须为规定范围内的整数；昵称最多 20 字；字符串通过 DOM textContent 展示，聊天不解析 HTML。广播慢连接有 1 秒发送期限。

HTTP `POST /api/lab` 支持生成配置或 `text`，以及 start/goal/algorithm。算法为 bfs/dfs/astar/all。工坊任务最多 4 个并行执行，生成尺寸 5..61 奇数；导入为 1..61；枚举预算返回 `complete`。

`GET /api/health` 提供健康状态，`/api/leaderboard` 提供历史最高单场分，`/api/config` 提供公开 WebRTC ICE 配置。配置中的 TURN 凭据若需要鉴权，应使用短期凭据服务，当前样例只适合受控演示部署。
