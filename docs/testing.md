# 验收记录

日期：2026-10-04。环境：Apple Silicon macOS，AppleClang 21.0.0，Python 3.12.14，aiohttp 3.14.3，CMake + Ninja。浏览器为 Codex 内置浏览器。以下记录只说明实际执行过的检查。

## 算法与桥接

`ctest --test-dir build --output-on-failure` 通过。300 个生成组合（100 个种子 × 3 个环路比例），每个 3 入口/3 出口，共 2700 对端点。检查路径四邻接、通路、端点、无重复，BFS 与 A* 最短步数一致；相同种子复现，文本导入/导出模型一致；无环迷宫只有一条简单路径。

有环小图枚举两条路径，资源预算触发时 complete=false；不可达地图返回空路径；起终点相同返回单格路径；空、全墙、非矩形、非法字符拒绝。Python 线程池并行调用 100 次生成/求解也通过，验证 C ABI 输出不串数据。

## 游戏与服务

`python -m unittest discover -s tests -p 'test_*.py' -v` 共 5 项测试通过：

- 库桥接线程安全；C++ 生成/搜索结果正确返回并释放。
- waiting 不能移动，墙壁不能穿越，移动过快和旧序号被拒绝，到出口完赛并禁止继续移动。
- SQLite 重开后身份和成绩保留，重复记录不会重复计数。
- 工坊错误尺寸、字符、端点、算法、非对象请求返回 400；有环地图全路径结果完整。
- 双玩家真实 WebSocket：加入、准备、非房主禁止开始、倒计时、聊天、同频道信令、完整移动完赛、战绩查询、断线移交房主、空房清理。

## 百人同场

`python -m scripts.load_test --players 100` 创建隔离数据库与服务，100 个真实 aiohttp WebSocket 客户端加入同一房间、准备、开始，在 15×15 / seed 42 地图逐步发送方向移动。测试器校验每名玩家实际在出口、步数等于路径长度，以及数据库真实记录数。

结果：100 / 100 完赛；每人 46 步，总计 4600 次有效移动，100 条战绩；竞速执行 5.48 秒。500 个应用往返延迟样本 p50=3.89ms，p95=5.53ms。原始数据在 `load-test.json`。

第一次百人测试器用固定 200ms 等待准备，可能在全员状态到达前发送 start，正确地被服务拒绝。修正测试器为等待“100 人全部准备”状态后再开始，结果通过；没有放松服务端权限规则。

## 浏览器与语音

实际打开页面，检查默认大厅、算法工坊；点击 BFS 演示得到 230 格扩展、32 步路径，可调速、暂停。截图是运行中的真实页面，保存在 `screenshots/`。

实际创建房间、准备、开始并观察倒计时；键盘 ArrowDown 后服务端状态从 0 步变为 1 步、剩余距离减少 1 格；300 秒超时结束与再赛按钮正常。390px iframe 实际布局检查 clientWidth=scrollWidth=390，无横向溢出；点击触屏“下”按钮后步数从 0 变为 1，剩余距离从 38 变为 37 格，离开房间回到大厅。退出未启用语音的房间不会再发送多余的 voice_leave 请求。

语音使用两个真实浏览器标签页和零音量合成 AudioContext 音轨。初次直连的 mDNS host ICE 一直处于 checking；使用本机测试 STUN 获取 loopback srflx 候选后，两端 connectionState 和 iceConnectionState 均为 connected，并实际收发约 1900+ RTP 音频包。成功截图 `screenshots/voice-test.jpg`。这证明 SDP/ICE/PeerConnection/音轨/RTP 链路实际连通，不只是信令转发。

复现：

```bash
.venv/bin/python -m scripts.local_stun
```

游戏服务另开终端运行，两页打开 `http://127.0.0.1:8765/tests/voice.html?local-stun`，创建/加入同一房间，各点击“连接合成音轨”。查看 connected 与 incoming/outgoing packets 增长。local_stun 仅作本机自检，不能用于公网部署。测试结束关闭它的终端即可。

尚未验证：真实麦克风音质、异地公网/NAT、100 台独立物理设备、Windows 原生 DLL、Docker 运行。部署配置可供复现；这些不计作已经完成的实测。
