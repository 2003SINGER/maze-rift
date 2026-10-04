import { Renderer } from "./renderer.js";
import { Voice } from "./voice.js";
const $ = (id) => document.getElementById(id),
  renderer = new Renderer($("maze"));
let socket,
  me = "",
  room = null,
  mode = "race",
  seq = 0,
  stateTime = 0,
  roomMaze = null,
  labMaze = null,
  result = null,
  pathIndex = 0;
let animation = null,
  paused = false,
  edit = false,
  reconnectTimer;
const storedName =
  localStorage.getItem("rift-name") ||
  `旅人${Math.floor(Math.random() * 900 + 100)}`;
$("nickname").value = storedName;
let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.add("hidden"), 4500);
}
function send(data) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
  else toast("连接尚未建立，请稍等。");
}
const voice = new Voice(send, toast);
function hide(id, hidden = true) {
  $(id).classList.toggle("hidden", hidden);
}
function overlay(title, text, button, action) {
  hide("overlay", false);
  const box = $("overlay").firstElementChild;
  box.replaceChildren();
  const small = document.createElement("p");
  small.className = "eyebrow";
  small.textContent = "THE WAY IS YOURS";
  const heading = document.createElement("h2");
  heading.textContent = title;
  const description = document.createElement("p");
  description.textContent = text;
  box.append(small, heading, description);
  if (button) {
    const b = document.createElement("button");
    b.className = "button primary";
    b.textContent = button;
    b.onclick = action;
    box.append(b);
  }
}
function identity() {
  return {
    type: "hello",
    name: $("nickname").value.trim() || storedName,
    token: localStorage.getItem("rift-token") || "",
  };
}
function connect() {
  clearTimeout(reconnectTimer);
  socket = new WebSocket(
    `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`,
  );
  socket.onopen = () => socket.send(JSON.stringify(identity()));
  socket.onclose = () => {
    $("connection").textContent = "连接断开";
    $("connection").classList.remove("online");
    if (room) {
      room = null;
      voice.leave(false);
      renderer.players = [];
      hide("leave-room");
      hide("copy-room");
      overlay(
        "连接已断开",
        "重新连接后，可以通过房间码重新加入观战。",
        "返回大厅",
        () => hide("overlay"),
      );
    }
    reconnectTimer = setTimeout(connect, 2500);
  };
  socket.onmessage = async (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === "welcome") {
      me = msg.id;
      renderer.me = me;
      localStorage.setItem("rift-token", msg.token);
      localStorage.setItem("rift-name", $("nickname").value.trim());
      $("connection").textContent = "已连接 · 实时";
      $("connection").classList.add("online");
      const code = new URL(location.href).searchParams.get("room");
      if (code && !room) {
        send({ type: "join", code });
        history.replaceState({}, "", location.pathname);
      }
    } else if (msg.type === "joined") {
      roomMaze = msg.maze;
      renderer.setMaze(msg.maze);
      renderer.players = [];
      renderer.lab = false;
      hide("overlay");
      seq = 0;
      $("room-code").value = msg.code;
      $("room-label").textContent = `房间 ${msg.code}`;
      $("arena-title").textContent = "同一张地图，不同的选择";
      $("map-caption").textContent =
        `${msg.maze.rows} × ${msg.maze.cols} · 随机 DFS`;
      hide("leave-room", false);
      hide("copy-room", false);
      $("voice").disabled = false;
      $("chat-log").replaceChildren();
    } else if (msg.type === "state") {
      room = msg;
      stateTime = performance.now();
      renderer.players = msg.players;
      const p = msg.players.find((p) => p.id === me);
      $("steps").textContent = p?.steps || 0;
      $("rank").textContent = p?.spectator ? "观战" : p?.rank || "—";
      $("player-count").textContent = `${msg.players.length} / 100`;
      $("ready").disabled = msg.phase !== "waiting";
      $("ready").textContent = p?.ready ? "已准备 ✓" : "准备";
      $("start").disabled =
        msg.owner !== me || !["waiting", "finished"].includes(msg.phase);
      $("start").textContent =
        msg.phase === "finished" ? "再来一局" : "开始比赛";
      $("phase").textContent =
        {
          waiting: "WAITING",
          countdown: "GET READY",
          running: "LIVE",
          finished: "FINISHED",
        }[msg.phase] || msg.phase;
      $("status-note").textContent = p?.spectator
        ? "你正在观战，下一局可参与竞速。"
        : msg.phase === "waiting"
          ? "点击准备。房主等所有人准备后开始。"
          : msg.phase === "finished"
            ? "本场结束，成绩已保存。房主可以开启下一局。"
            : p?.finish_ms !== null
              ? "已抵达出口，看看朋友们走到了哪里。"
              : "排行按剩余最短距离更新，最终按抵达时间结算。";
      renderPlayers(msg.players);
      if (msg.phase === "countdown")
        overlay(
          String(Math.max(1, Math.ceil(msg.countdown_ms / 1000))),
          "所有探索者，同一起点。",
        );
      else if (msg.phase === "running") hide("overlay");
      else if (
        msg.phase === "finished" &&
        msg.revision !== Number($("overlay").dataset.revision)
      ) {
        $("overlay").dataset.revision = String(msg.revision);
        overlay(
          p?.finish_ms !== null ? "你找到了出口。" : "这一场，暂告一段落。",
          p?.finish_ms !== null
            ? `用时 ${(p.finish_ms / 1000).toFixed(2)} 秒 · ${p.steps} 步 · ${p.score} 分`
            : "时间已到，下一次会更熟悉这张地图。",
          "查看地图",
          () => hide("overlay"),
        );
      }
    } else if (msg.type === "lobby") renderRooms(msg.rooms);
    else if (msg.type === "left") {
      room = null;
      voice.leave(false);
      roomMaze = null;
      renderer.players = [];
      hide("leave-room");
      hide("copy-room");
      $("ready").disabled = true;
      $("start").disabled = true;
      $("ready").textContent = "准备";
      $("start").textContent = "开始比赛";
      $("status-note").textContent = "找到薄荷色出口。你只需要勇敢向前。";
      $("voice").disabled = true;
      $("players").replaceChildren();
      $("arena-title").textContent = "等待探索者";
      $("room-label").textContent = "SEED 42";
      $("phase").textContent = "STANDBY";
      $("steps").textContent = 0;
      $("rank").textContent = "—";
      $("player-count").textContent = "0 / 100";
      await preview();
      overlay(
        "准备好下一次探索了吗？",
        "换一张地图，也换一个方向。",
        "创建房间",
        createRoom,
      );
    } else if (msg.type === "error") {
      toast(msg.message);
      if (msg.message.includes("Voice") || msg.message.includes("voice")) {
        voice.leave();
        $("voice").textContent = "加入语音";
      }
    } else if (msg.type === "chat") addChat(msg.name, msg.text);
    else if (msg.type === "finish")
      toast(`${msg.name} 已抵达出口 · ${(msg.ms / 1000).toFixed(2)} 秒`);
    else if (["signal", "voice_peers", "voice_left"].includes(msg.type)) {
      try {
        await voice.handle(msg);
      } catch (error) {
        toast(`语音：${error.message}`);
      }
    } else if (msg.type === "pong")
      $("connection").textContent =
        `已连接 · ${Math.round(performance.now() - msg.stamp)} ms`;
  };
}
function renderPlayers(players) {
  const fragment = document.createDocumentFragment();
  for (const p of players) {
    const row = document.createElement("div");
    row.className = `player ${p.id === me ? "me" : ""}`;
    const place = document.createElement("span");
    place.className = "place";
    place.textContent = String(p.rank).padStart(2, "0");
    const dot = document.createElement("i");
    dot.className = "dot";
    dot.style.background = p.color;
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = p.name + (p.id === me ? " · 你" : "");
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = p.spectator
      ? "观战"
      : p.finish_ms !== null
        ? `${(p.finish_ms / 1000).toFixed(1)}s`
        : room?.phase === "waiting"
          ? p.ready
            ? "准备 ✓"
            : "等待"
          : `${p.distance} 格`;
    row.append(place, dot, name, meta);
    if (p.voice) {
      const mic = document.createElement("span");
      mic.textContent = "◉";
      mic.title = `语音小队 ${p.voice}`;
      row.append(mic);
    }
    fragment.append(row);
  }
  $("players").replaceChildren(fragment);
}
function renderRooms(rooms) {
  const fragment = document.createDocumentFragment();
  for (const r of rooms) {
    const b = document.createElement("button");
    b.className = "room-item";
    b.textContent = `${r.code} · ${r.rows}×${r.cols}`;
    const count = document.createElement("span");
    count.textContent = `${r.count} 人 ${r.phase === "waiting" ? "→" : "观战"}`;
    b.append(count);
    b.onclick = () => send({ type: "join", code: r.code });
    fragment.append(b);
  }
  if (!rooms.length) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "暂时没有房间，创建第一场。";
    fragment.append(p);
  }
  $("rooms").replaceChildren(fragment);
}
function addChat(name, text) {
  const p = document.createElement("p"),
    b = document.createElement("b");
  b.textContent = `${name} `;
  p.append(b, document.createTextNode(text));
  $("chat-log").append(p);
  while ($("chat-log").children.length > 100)
    $("chat-log").firstElementChild.remove();
  $("chat-log").scrollTop = $("chat-log").scrollHeight;
}
function createRoom() {
  send({
    type: "create",
    size: Number($("difficulty").value),
    public: !$("private-room").checked,
  });
}
$("create-room").onclick = createRoom;
$("hero-play").onclick = createRoom;
$("match").onclick = () =>
  send({ type: "match", size: Number($("difficulty").value) });
$("join-room").onclick = () =>
  send({ type: "join", code: $("room-code").value });
$("room-code").onkeydown = (e) => {
  if (e.key === "Enter") $("join-room").click();
};
$("refresh").onclick = () => send({ type: "lobby" });
$("rename").onclick = () => {
  if (room) {
    toast("请离开房间后修改名字");
    return;
  }
  localStorage.setItem("rift-name", $("nickname").value.trim());
  socket.close();
};
$("ready").onclick = () => send({ type: "ready" });
$("start").onclick = () =>
  send({ type: room?.phase === "finished" ? "restart" : "start" });
$("leave-room").onclick = () => {
  voice.leave();
  send({ type: "leave" });
};
$("copy-room").onclick = async () => {
  const url = new URL(location.href);
  url.searchParams.set("room", room.code);
  try {
    await navigator.clipboard.writeText(url.href);
    toast(`邀请链接已复制 · 房间 ${room.code}`);
  } catch {
    toast(`房间码：${room.code}`);
  }
};
$("chat-form").onsubmit = (e) => {
  e.preventDefault();
  if (!room) return toast("先加入一个房间");
  const text = $("chat-input").value.trim();
  if (text) {
    send({ type: "chat", text });
    $("chat-input").value = "";
  }
};
for (let n = 5; n <= 25; n++) {
  const o = document.createElement("option");
  o.value = n;
  o.textContent = `语音小队 ${n}`;
  $("voice-channel").append(o);
}
$("voice").onclick = async () => {
  if (voice.stream) {
    voice.leave();
    $("voice").textContent = "加入语音";
    return;
  }
  try {
    await voice.join(Number($("voice-channel").value));
    $("voice").textContent = "退出语音";
    $("voice-note").textContent = "麦克风已开启 · 点击退出语音可关闭";
  } catch (e) {
    toast(e.message);
  }
};
$("voice-channel").onchange = () => {
  if (voice.stream) {
    voice.leave();
    $("voice").textContent = "加入语音";
  }
};
fetch("/api/config")
  .then((r) => (r.ok ? r.json() : {}))
  .then((c) => (voice.iceServers = c.ice_servers || []))
  .catch(() => {});

function move(direction) {
  if (mode === "race" && room?.phase === "running")
    send({ type: "move", direction, seq: seq++ });
}
const keyMap = {
  ArrowUp: "up",
  ArrowRight: "right",
  ArrowDown: "down",
  ArrowLeft: "left",
  w: "up",
  d: "right",
  s: "down",
  a: "left",
};
const keys = new Set();
let lastMove = 0;
document.addEventListener("keydown", (e) => {
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName))
    return;
  const direction = keyMap[e.key];
  if (direction) {
    e.preventDefault();
    keys.add(direction);
    if (!e.repeat) {
      move(direction);
      lastMove = performance.now();
    }
  }
});
document.addEventListener("keyup", (e) => keys.delete(keyMap[e.key]));
window.addEventListener("blur", () => keys.clear());
document.querySelectorAll("[data-direction]").forEach((b) => {
  b.onpointerdown = (e) => {
    e.preventDefault();
    keys.add(b.dataset.direction);
    move(b.dataset.direction);
    b.setPointerCapture(e.pointerId);
  };
  b.onpointerup = b.onpointercancel = () => keys.delete(b.dataset.direction);
});
setInterval(() => {
  if (keys.size && performance.now() - lastMove > 105) {
    move([...keys].at(-1));
    lastMove = performance.now();
  }
}, 20);
$("maze").onclick = (e) => {
  const id = renderer.cellAt(e);
  if (id < 0) return;
  if (mode === "lab" && edit) {
    if (e.shiftKey) {
      labMaze.cells[id] = 0;
      labMaze.entrances = [id];
    } else if (e.altKey) {
      labMaze.cells[id] = 0;
      labMaze.exits = [id];
    } else if (!labMaze.entrances.includes(id) && !labMaze.exits.includes(id))
      labMaze.cells[id] = 1 - labMaze.cells[id];
    renderer.visited = [];
    renderer.path = [];
    gateOptions();
  } else if (mode === "race" && room) {
    const p = room.players.find((p) => p.id === me),
      c = roomMaze.cols;
    const delta = id - p.pos;
    if (delta === c) move("down");
    else if (delta === -c) move("up");
    else if (delta === 1 && Math.floor(id / c) === Math.floor(p.pos / c))
      move("right");
    else if (delta === -1 && Math.floor(id / c) === Math.floor(p.pos / c))
      move("left");
  }
};

async function labRequest(body) {
  const response = await fetch("/api/lab", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}
async function preview() {
  try {
    const data = await labRequest({ rows: 21, cols: 31, seed: 42 });
    if (!room && mode === "race") renderer.setMaze(data.maze);
  } catch (e) {
    toast(e.message);
  }
}
function settings() {
  return {
    rows: Number($("lab-rows").value),
    cols: Number($("lab-cols").value),
    seed: Number($("seed").value),
    gates: Number($("gates").value),
    braid: Number($("braid").value),
  };
}
function mapText(m) {
  const chars = m.cells.map(String);
  m.entrances.forEach((i) => (chars[i] = "S"));
  m.exits.forEach((i) => (chars[i] = "E"));
  return Array.from({ length: m.rows }, (_, r) =>
    chars.slice(r * m.cols, (r + 1) * m.cols).join(""),
  ).join("\n");
}
function gateOptions() {
  for (const [id, list] of [
    ["start-gate", labMaze.entrances],
    ["end-gate", labMaze.exits],
  ]) {
    $(id).replaceChildren();
    for (const [i, pos] of list.entries()) {
      const o = document.createElement("option");
      o.value = pos;
      o.textContent = `${i + 1} · (${Math.floor(pos / labMaze.cols)},${pos % labMaze.cols})`;
      $(id).append(o);
    }
  }
}
async function generate() {
  try {
    const data = await labRequest(settings());
    labMaze = data.maze;
    renderer.setMaze(labMaze);
    renderer.players = [];
    gateOptions();
    result = null;
    animation = null;
    hide("overlay");
    $("room-label").textContent = `SEED ${$("seed").value}`;
    $("map-caption").textContent =
      `${labMaze.rows} × ${labMaze.cols} · 随机 DFS`;
    $("steps").textContent = "0";
    $("rank").textContent = "—";
    $("analysis-data").replaceChildren();
  } catch (e) {
    toast(e.message);
  }
}
function selectPath() {
  const paths = result?.paths || [result?.path || []];
  pathIndex = Math.max(0, Math.min(pathIndex, paths.length - 1));
  renderer.path = paths[pathIndex] || [];
  $("path-index").textContent =
    `路径 ${paths.length ? pathIndex + 1 : 0} / ${paths.length}`;
  $("steps").textContent = renderer.path.length ? renderer.path.length - 1 : 0;
}
function analysis(data, algorithm) {
  const descriptions = {
    bfs: "BFS 用队列逐层探索。每条边权重都是 1，首次到达出口时得到最短路径。",
    dfs: "DFS 用栈优先走向更深处，再回退。它找到的是一条可行路径，不保证最短。",
    astar:
      "A* 用优先队列，按 g + h 扩展。h 是曼哈顿距离，在四邻接无权网格中保证最短路径。",
    all: "回溯枚举不重复经过格子的简单路径。结果按长度排序；有环地图的路径数可能指数增长。",
  };
  $("analysis-text").textContent = descriptions[algorithm];
  const paths = data.result.paths || [],
    rows = [
      ["计算耗时", `${data.duration_ms} ms`],
      ["扩展格数", data.result.visited?.length ?? data.result.expanded],
      [
        "路径数量",
        algorithm === "all"
          ? `${paths.length}${data.result.complete ? "" : "（未枚举完）"}`
          : data.result.path.length
            ? 1
            : 0,
      ],
    ];
  if (paths.length)
    rows.push([
      "最短 / 最长",
      `${paths[0].length - 1} / ${paths.at(-1).length - 1} 步`,
    ]);
  $("analysis-data").replaceChildren();
  for (const [k, v] of rows) {
    const div = document.createElement("div"),
      dt = document.createElement("dt"),
      dd = document.createElement("dd");
    dt.textContent = k;
    dd.textContent = v;
    div.append(dt, dd);
    $("analysis-data").append(div);
  }
  $("status-note").textContent =
    algorithm === "all" && !data.result.complete
      ? "达到 1000 条路径或 100000 次扩展预算。当前结果不是全路径，最短/最长仅针对已找到的路径。"
      : data.result.path?.length || paths.length
        ? "紫色标记搜索过程，亮紫色标记最终路径。"
        : "没有可行路径。试试调整墙壁或选择其他出入口。";
}
async function solve() {
  if (!labMaze) return;
  try {
    animation = null;
    const algo = $("algorithm").value;
    const data = await labRequest({
      text: mapText(labMaze),
      start: Number($("start-gate").value),
      goal: Number($("end-gate").value),
      algorithm: algo,
    });
    result = data.result;
    pathIndex = 0;
    renderer.path = [];
    renderer.visited = [];
    analysis(data, algo);
    if (algo === "all") {
      selectPath();
      $("rank").textContent = result.paths.length;
    } else {
      paused = false;
      $("pause").textContent = "暂停";
      animation = { order: result.visited, cursor: 0, last: performance.now() };
    }
    $("maze").focus();
  } catch (e) {
    toast(e.message);
  }
}
$("generate").onclick = generate;
$("solve").onclick = solve;
$("pause").onclick = () => {
  paused = !paused;
  $("pause").textContent = paused ? "继续" : "暂停";
};
$("speed").oninput = () => {
  $("speed-label").textContent = `${$("speed").value} 格 / 秒`;
};
$("path-prev").onclick = () => {
  pathIndex--;
  selectPath();
};
$("path-next").onclick = () => {
  pathIndex++;
  selectPath();
};
$("edit").onclick = () => {
  edit = !edit;
  renderer.edit = edit;
  animation = null;
  $("edit").textContent = edit ? "结束编辑" : "编辑墙壁";
  toast(
    edit
      ? "点击切换墙壁；Shift / Alt 点击设置入口 / 出口"
      : "编辑结束，重新搜索可验证地图",
  );
};
$("export").onclick = () => {
  if (!labMaze) return;
  const url = URL.createObjectURL(
    new Blob([mapText(labMaze) + "\n"], { type: "text/plain" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `maze-${$("seed").value}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$("maze-file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 20000) return toast("迷宫文件不能超过 20 KB");
  try {
    const text = await file.text();
    const data = await labRequest({ text });
    labMaze = data.maze;
    renderer.setMaze(labMaze);
    gateOptions();
    animation = null;
    result = null;
    hide("overlay");
    $("room-label").textContent = "IMPORTED";
    $("map-caption").textContent =
      `${labMaze.rows} × ${labMaze.cols} · 文件导入`;
    toast("地图已导入");
  } catch (e) {
    toast(e.message);
  } finally {
    e.target.value = "";
  }
};
async function switchMode(next) {
  if (next === mode) return;
  if (room && next === "lab")
    return toast("请先离开竞速房间，再进入算法工坊。");
  mode = next;
  renderer.lab = next === "lab";
  renderer.players = [];
  renderer.edit = false;
  edit = false;
  $("race-tab").classList.toggle("active", mode === "race");
  $("lab-tab").classList.toggle("active", mode === "lab");
  hide("race-setup", mode === "lab");
  hide("lab-setup", mode === "race");
  hide("race-controls", mode === "lab");
  hide("path-controls", mode === "race");
  hide("ranking-panel", mode === "lab");
  hide("analysis-panel", mode === "race");
  hide("social-panel", mode === "lab");
  hide("pause", mode === "race");
  $("heading").textContent =
    mode === "lab" ? "看见算法，找到答案。" : "每个转角，都有可能。";
  $("eyebrow").textContent =
    mode === "lab" ? "UNDERSTAND EVERY TURN." : "FIND YOUR WAY. TOGETHER.";
  $("subtitle").textContent =
    mode === "lab"
      ? "同一张地图，三种搜索。生成、编辑、回放，理解路径是怎样被找到的。"
      : "走出迷宫，也走在朋友前面。随机地图，同一起点，公平竞速。";
  $("stats-heading").textContent = mode === "lab" ? "这次搜索" : "这一场";
  $("steps-label").textContent = mode === "lab" ? "路径步数" : "移动步数";
  $("rank-label").textContent = mode === "lab" ? "已探索格数" : "当前名次";
  $("phase").textContent = mode === "lab" ? "ALGORITHM" : "STANDBY";
  if (mode === "lab") {
    $("arena-title").textContent = "路径的诞生";
    await generate();
  } else {
    animation = null;
    $("arena-title").textContent = "等待探索者";
    $("room-label").textContent = "SEED 42";
    $("steps").textContent = "0";
    $("rank").textContent = "—";
    $("status-note").textContent = "找到薄荷色出口。你只需要勇敢向前。";
    $("map-caption").textContent = "随机 DFS 生成 · 每场一张新地图";
    await preview();
    overlay(
      "准备好迷路了吗？",
      "创建房间开始单人探索，或者邀请朋友一起。",
      "开始探索 ↗",
      createRoom,
    );
  }
}
$("race-tab").onclick = () => switchMode("race");
$("lab-tab").onclick = () => switchMode("lab");
function animate(time) {
  if (mode === "lab" && animation) {
    if (!paused) {
      animation.cursor +=
        ((time - animation.last) * Number($("speed").value)) / 1000;
      renderer.visited = animation.order.slice(0, Math.floor(animation.cursor));
      $("rank").textContent = renderer.visited.length;
      if (animation.cursor >= animation.order.length) {
        selectPath();
        animation = null;
      }
    }
    if (animation) animation.last = time;
  }
  if (mode === "race") {
    let ms = room?.elapsed_ms || 0;
    if (room?.phase === "running") ms += time - stateTime;
    const secs = Math.floor(ms / 1000);
    $("timer").innerHTML =
      `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}<span>.${String(Math.floor((ms % 1000) / 10)).padStart(2, "0")}</span>`;
  }
  requestAnimationFrame(animate);
}
$("records").onclick = async () => {
  try {
    const r = await fetch("/api/leaderboard");
    const records = await r.json();
    $("records-list").replaceChildren();
    for (const [i, p] of records.entries()) {
      const row = document.createElement("div");
      row.className = "player";
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = `${i + 1}. ${p.name}`;
      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = `${p.score} 分 · 完赛 ${p.wins} 次`;
      row.append(name, meta);
      $("records-list").append(row);
    }
    if (!records.length)
      $("records-list").textContent = "第一场完赛之后，你的名字会出现在这里。";
    $("leaderboard").showModal();
  } catch (e) {
    toast(e.message);
  }
};
$("close-records").onclick = () => $("leaderboard").close();
connect();
preview();
requestAnimationFrame(animate);
setInterval(() => {
  if (socket?.readyState === WebSocket.OPEN)
    send({ type: "ping", stamp: performance.now() });
}, 5000);
