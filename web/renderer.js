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
    ctx.fillStyle = "#111d25";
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
      ctx.fillStyle = "#273640";
      ctx.fillRect(g.x - 2, g.y - 2, m.cols * s + 4, m.rows * s + 4);
      for (let id = 0; id < m.cells.length; id++)
        tile(id, m.cells[id] ? "#22323d" : "#0e1920", m.cells[id] ? 0.7 : 0);
      for (const id of this.trail) tile(id, "#665733", s * 0.17);
      for (const id of this.visited) tile(id, "#464162", s * 0.1);
      for (const id of this.path) tile(id, "#a29bfe", s * 0.22);
      for (const id of m.entrances) tile(id, "#f6bd60", s * 0.14);
      for (const id of m.exits) {
        tile(id, "#61ddba", s * 0.12);
        ctx.fillStyle = "#10292a";
        ctx.font = `bold ${s * 0.55}px system-ui`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          "↗",
          g.x + ((id % m.cols) + 0.5) * s,
          g.y + (Math.floor(id / m.cols) + 0.5) * s,
        );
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
        ctx.beginPath();
        ctx.arc(x, y, s * (p.id === this.me ? 0.31 : 0.22), 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = p.id === this.me ? 12 : 3;
        ctx.fill();
        ctx.shadowBlur = 0;
        if (p.id === this.me) {
          ctx.strokeStyle = "#ffedc5";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          this.trail.add(p.pos);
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
