import { knight } from "./scene.js";
// Rendering consumes state; it never decides movement or victory.
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.maze = null;
    this.players = [];
    this.me = "";
    this.visited = [];
    this.path = [];
    this.positions = new Map();
    this.trail = new Set();
    this.last = performance.now();
    this.lab = false;
    this.edit = false;
    new ResizeObserver(() => this.resize()).observe(canvas);
    requestAnimationFrame((t) => this.draw(t));
  }
  resize() {
    const box = this.canvas.getBoundingClientRect(),
      dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = box.width * dpr;
    this.canvas.height = box.height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setMaze(maze) {
    this.maze = maze;
    this.positions.clear();
    this.trail.clear();
    this.visited = [];
    this.path = [];
  }
  geometry() {
    const { width, height } = this.canvas.getBoundingClientRect();
    const size = Math.min(
      (width - 40) / this.maze.cols,
      (height - 42) / this.maze.rows,
    );
    return {
      size,
      x: (width - size * this.maze.cols) / 2,
      y: (height - size * this.maze.rows) / 2,
    };
  }
  cellAt(event) {
    if (!this.maze) return -1;
    const box = this.canvas.getBoundingClientRect(),
      g = this.geometry();
    const c = Math.floor((event.clientX - box.left - g.x) / g.size),
      r = Math.floor((event.clientY - box.top - g.y) / g.size);
    return r >= 0 && r < this.maze.rows && c >= 0 && c < this.maze.cols
      ? r * this.maze.cols + c
      : -1;
  }
  draw(time) {
    const ctx = this.ctx,
      box = this.canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, box.width, box.height);
    ctx.fillStyle = "#14132f";
    ctx.fillRect(0, 0, box.width, box.height);
    if (this.maze && box.width) {
      const m = this.maze,
        g = this.geometry(),
        s = g.size;
      const tile = (id, color, inset = 0) => {
        ctx.fillStyle = color;
        ctx.fillRect(
          g.x + (id % m.cols) * s + inset,
          g.y + Math.floor(id / m.cols) * s + inset,
          s - inset * 2 + 0.4,
          s - inset * 2 + 0.4,
        );
      };
      ctx.fillStyle = "#100e27";
      ctx.fillRect(g.x, g.y, m.cols * s, m.rows * s);
      for (let id = 0; id < m.cells.length; id++) {
        if (!m.cells[id]) continue;
        const left = g.x + (id % m.cols) * s;
        const top = g.y + Math.floor(id / m.cols) * s;
        tile(id, "#343264");
        const ledge = m.cells[id + m.cols] ? 0 : s * 0.24;
        ctx.fillStyle = id % 7 ? "#6963a5" : "#766eb2";
        ctx.fillRect(left, top, s + 0.4, s - ledge + 0.3);
        if (!m.cells[id - m.cols]) {
          ctx.fillStyle = "#aaa1e2";
          ctx.fillRect(left, top, s + 0.4, Math.max(1, s * 0.09));
        }
        if (s > 10 && id % 3 === 1) {
          ctx.fillStyle = "#534e90";
          ctx.fillRect(left + s * 0.24, top + s * 0.38, s * 0.26, s * 0.12);
        }
      }
      for (const id of this.trail) tile(id, "#eeb268", s * 0.42);
      for (const id of this.visited) tile(id, "#326d89", s * 0.1);
      for (const id of this.path) tile(id, "#ffdd87", s * 0.22);
      for (const id of m.entrances) tile(id, "#f6bd60", s * 0.14);
      for (const id of m.exits) {
        const x = g.x + (id % m.cols) * s,
          y = g.y + Math.floor(id / m.cols) * s;
        ctx.fillStyle = "#65ffcb";
        ctx.fillRect(x + 0.12 * s, y + 0.28 * s, 0.76 * s, 0.72 * s);
        ctx.fillRect(x + 0.24 * s, y + 0.14 * s, 0.52 * s, 0.17 * s);
        ctx.fillStyle = "#13445c";
        ctx.fillRect(x + 0.26 * s, y + 0.36 * s, 0.48 * s, 0.64 * s);
        ctx.fillStyle = "#fff4ba";
        ctx.fillRect(x + 0.44 * s, y + 0.22 * s, 0.12 * s, 0.12 * s);
      }
      // Exponential interpolation makes the visual motion frame-rate independent.
      const alpha = 1 - Math.exp(-Math.min(time - this.last, 100) / 45);
      for (const p of [...this.players].sort(
        (a, b) => (a.id === this.me) - (b.id === this.me),
      )) {
        const target = { x: p.pos % m.cols, y: Math.floor(p.pos / m.cols) };
        const prev = this.positions.get(p.id) || target;
        prev.x += (target.x - prev.x) * alpha;
        prev.y += (target.y - prev.y) * alpha;
        this.positions.set(p.id, prev);
        const x = g.x + (prev.x + 0.5) * s,
          y = g.y + (prev.y + 0.5) * s;
        if (p.id === this.me) {
          knight(ctx, x, y, Math.max(1, s / 10), "#ffd058");
          this.trail.add(p.pos);
        } else {
          knight(ctx, x, y, Math.max(0.6, s / 13), p.color);
        }
      }
      if (this.edit) {
        ctx.strokeStyle = "#61ddba";
        ctx.lineWidth = 1;
        ctx.strokeRect(g.x - 4, g.y - 4, m.cols * s + 8, m.rows * s + 8);
      }
    }
    this.last = time;
    requestAnimationFrame((t) => this.draw(t));
  }
}
