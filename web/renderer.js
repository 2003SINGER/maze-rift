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
    this.lab = false;
    this.edit = false;
    new ResizeObserver(() => this.resize()).observe(canvas);
    requestAnimationFrame(() => this.draw());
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
  draw() {
    const ctx = this.ctx,
      box = this.canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, box.width, box.height);
    if (this.maze && box.width) {
      const m = this.maze,
        g = this.geometry(),
        s = g.size;
      const x = (id) => g.x + ((id % m.cols) + 0.5) * s;
      const y = (id) => g.y + (Math.floor(id / m.cols) + 0.5) * s;
      function square(id, size) {
        const left = x(id) - size / 2,
          top = y(id) - size / 2;
        ctx.fillRect(
          Math.round(left),
          Math.round(top),
          Math.round(left + size) - Math.round(left),
          Math.round(top + size) - Math.round(top),
        );
      }
      ctx.fillStyle = "#222";
      for (let id = 0; id < m.cells.length; id++)
        if (m.cells[id]) square(id, s);
      ctx.fillStyle = "#ddd";
      for (const id of this.visited) square(id, s);
      ctx.fillStyle = "#111";
      for (const id of this.path) square(id, Math.max(2, s * 0.27));
      ctx.font = "bold " + Math.max(7, s * 0.73) + "px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const [ids, label] of [
        [m.entrances, "S"],
        [m.exits, "E"],
      ]) {
        for (const id of ids) {
          ctx.fillStyle = "white";
          square(id, s);
          ctx.fillStyle = "#111";
          ctx.fillText(label, x(id), y(id));
        }
      }

      // Use confirmed cell changes so a blocked move never turns the arrow.
      for (const p of [...this.players].sort(
        (a, b) => (a.id === this.me) - (b.id === this.me),
      )) {
        const prev = this.positions.get(p.id);
        let angle = prev?.angle ?? Math.PI / 2;
        if (prev && prev.id !== p.pos)
          angle = Math.atan2(y(p.pos) - y(prev.id), x(p.pos) - x(prev.id));
        this.positions.set(p.id, { id: p.pos, angle });
        ctx.save();
        ctx.translate(x(p.pos), y(p.pos));
        ctx.fillStyle = "white";
        ctx.fillRect(-s * 0.48, -s * 0.48, s * 0.96, s * 0.96);
        ctx.beginPath();
        if (p.id === this.me) {
          ctx.rotate(angle);
          ctx.fillStyle = "#c00";
          ctx.moveTo(s * 0.44, 0);
          ctx.lineTo(-s * 0.33, -s * 0.34);
          ctx.lineTo(-s * 0.33, s * 0.34);
        } else {
          ctx.fillStyle = "#555";
          ctx.arc(0, 0, s * 0.26, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.restore();
      }
      if (this.edit) {
        ctx.strokeStyle = "#555";
        ctx.lineWidth = 1;
        ctx.strokeRect(g.x - 4, g.y - 4, m.cols * s + 8, m.rows * s + 8);
      }
    }
    requestAnimationFrame(() => this.draw());
  }
}
