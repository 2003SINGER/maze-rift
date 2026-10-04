# 运行与部署

## 本地

`bash scripts/run.sh` 编译 C++、创建隔离 Python 环境、安装依赖并启动服务。打开 http://127.0.0.1:8765。默认绑定本机；终端 Ctrl+C 停止。改端口：`bash scripts/run.sh --port 9000`。

Python 3.12+，CMake 3.20+，C++17 编译器。macOS 可用 Command Line Tools + Homebrew CMake；Ubuntu/WSL2 可安装 `build-essential cmake python3 python3-venv`。SQLite 来自 Python 标准库。原生 Windows C++ DLL 已设置导出和搜索路径，但尚未做 Windows 运行验收，优先 WSL2。

想测试两个普通游戏客户端，请用不同浏览器或无痕窗口；同一持久化访客 token 不允许同时登录两次。

## 局域网

启动 `bash scripts/run.sh --host 0.0.0.0`，让朋友访问主机的局域网 IP。主机需要允许 8765 端口入站。可正常竞速、聊天；浏览器在普通局域网 HTTP 上通常不开放麦克风，语音需 HTTPS。

## 互联网 / HTTPS

推荐一台 Linux 主机运行服务，Caddy 负责 HTTPS 和 WebSocket 代理。把你的真实域名指向主机，在主机放以下 Caddy 配置（`maze.example.com` 是占位域名）：

```caddy
maze.example.com {
    reverse_proxy 127.0.0.1:8765
}
```

启动服务并保持进程运行，Caddy 管理证书。只开放反向代理需要的端口，游戏服务仍监听 127.0.0.1。README 的启动程序不自带公网托管；域名、服务器和证书要按部署环境配置。

语音在同一局域网可用 host ICE；跨 NAT 建议配置 STUN，并在直连失败时配置 TURN。启动前设置：

```bash
export RIFT_ICE_SERVERS='[{"urls":"stun:stun.l.google.com:19302"}]'
bash scripts/run.sh
```

自有 TURN 的配置形态：`{"urls":"turn:YOUR_HOST:3478","username":"TEMP_USER","credential":"TEMP_PASSWORD"}`。配置通过 `/api/config` 给浏览器，生产环境需使用短期 TURN 凭据。不要把长期凭据提交到 GitHub。普通 WebRTC 语音不经过游戏服务，所以仅部署 HTTPS 不一定能跨越所有 NAT。

## Docker（配置已提供，待容器运行验收）

```bash
docker build -t maze-rift .
docker run --rm -p 127.0.0.1:8765:8765 -v maze-rift-data:/app/data maze-rift
```

持久化 `data/`，不要发布数据库。活动房间不会跨服务重启恢复。当前访客身份、公开房间与最高单场分适合课程展示；若做长期公开服务，应再加入账户管理、滥用控制、短期 TURN 凭据和跨网稳定性验证。

## 验证部署

健康检查 `GET /api/health`，打开两台设备同一房间，确认移动与成绩；再用 HTTPS 麦克风试听。`/tests/voice.html` 可用零音量合成音轨检查真实 WebRTC RTP 收发，不需要麦克风权限。正式展示时先让两台设备各加入同一语音小队。
