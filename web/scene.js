// Original low-resolution artwork. A fixed seed keeps the skyline stable on resize.
export class NightScene {
  constructor(canvas) {
    this.canvas = canvas;
    new ResizeObserver(() => this.paint()).observe(canvas);
  }

  paint() {
    const canvas = this.canvas;
    if (!canvas.clientWidth) return;
    const h = (canvas.height = 240);
    const w = (canvas.width = Math.round(
      (h * canvas.clientWidth) / canvas.clientHeight,
    ));
    const ctx = canvas.getContext("2d");
    let seed = 46;
    const rand = (n) => {
      seed = (seed * 16807) % 2147483647;
      return Math.floor((seed / 2147483647) * n);
    };
    function rect(color, x, y, width, height) {
      ctx.fillStyle = color;
      ctx.fillRect(Math.floor(x), Math.floor(y), width, height);
    }
    const sky = ctx.createLinearGradient(0, 0, 0, 178);
    ["#10102e", "#333478", "#95559a", "#ff996e"].forEach((c, i) =>
      sky.addColorStop(i / 3, c),
    );
    rect(sky, 0, 0, w, h);
    for (let i = 0; i < w / 2; i++) {
      const x = rand(w),
        y = rand(120);
      rect("#fff6df99", x, y, 1, 1);
      if (!rand(15)) {
        rect("#ffedbb", x - 1, y, 3, 1);
        rect("#ffedbb", x, y - 1, 1, 3);
      }
    }
    const moon = Math.floor(w * 0.75);
    for (let r of [33, 27, 22]) {
      for (let y = -r; y <= r; y++) {
        const dx = Math.floor(Math.sqrt(r * r - y * y));
        rect(
          r === 22 ? "#ffefbb" : "#ffbc8c19",
          moon - dx,
          60 + y,
          2 * dx + 1,
          1,
        );
      }
    }
    for (let i = 0; i < 25; i++)
      rect("#ee9ca33d", rand(w), 70 + rand(64), 10 + rand(50), 1 + rand(2));
    for (let layer = 0; layer < 3; layer++) {
      let noise = 0;
      for (let x = 0; x < w; x++) {
        noise = noise * 0.91 + rand(3) - 1;
        const y =
          137 +
          layer * 13 +
          Math.sin(x / 28 + layer * 4) * 13 +
          Math.sin(x / 10 + layer * 4) * 6 +
          noise;
        rect(["#76467c", "#483565", "#2b2753"][layer], x, y, 1, 180);
      }
    }
    // Broken keep, with a lit gate and pennants.
    const keep = Math.floor(0.71 * w);
    for (let i = -29; i <= 29; i++)
      rect(
        "#1b193e",
        keep + i,
        124 + Math.floor(Math.abs(i) * 0.8) + rand(4),
        1,
        70,
      );
    for (const [offset, top, width] of [
      [-17, 106, 9],
      [13, 98, 10],
      [-8, 90, 19],
      [2, 76, 8],
    ]) {
      const x = keep + offset;
      rect("#19173b", x, top, width, 136 - top);
      rect("#413167", x + width - 2, top, 2, 134 - top);
      for (let j = 0; j < width; j += 4) rect("#19173b", x + j, top - 2, 2, 3);
      for (let y = top + 5; y < 123; y += 8) rect("#ffc56c", x + 3, y, 1, 3);
      rect("#19173b", x + 1, top - 12, 1, 12);
      rect("#ff6459", x + 2, top - 12, 7, 3);
      rect("#ff6459", x + 8, top - 11, 4, 3);
    }
    rect("#ffc677", keep - 2, 118, 6, 12);
    rect("#fff2af", keep - 1, 117, 4, 13);
    rect("#272656", 0, 177, w, 63);
    for (let i = 0; i < w * 2; i++)
      rect(
        ["#575088", "#a66b98", "#363167"][rand(3)],
        rand(w),
        177 + rand(55),
        rand(14),
        1,
      );
    for (let y = 177; y < 227; y++)
      rect("#ffae8099", keep - rand(12), y, rand(20), 1);
    function pine(x, y, size, color) {
      rect(color, x - 1, y - size, 2, size);
      for (let i = 0; i < size * 0.85; i++) {
        const dx = Math.floor(i * 0.23 * (0.65 + (i % 9) / 17));
        rect(color, x - dx, y - size + i, dx * 2 + 1, 1);
      }
    }
    for (let x = 0; x < w; x++) {
      const y =
        220 - 32 * Math.cos((x / w) * 2 * Math.PI) - 7 * Math.sin(x / 17);
      rect("#100f29", x, y, 1, 130);
      if (x < w * 0.47 || x > w * 0.85) {
        if (!rand(5)) pine(x, y, 15 + rand(32), "#100f29");
      }
    }
    for (let i = 0; i < 10; i++)
      pine(
        i % 2 ? w - rand(w * 0.12) : rand(w * 0.12),
        206,
        48 + rand(85),
        "#0d0d24",
      );
    if (document.body.classList.contains("solo")) return;
    // A wandering knight at the edge of the lake.
    const x = Math.floor(w * 0.54);
    rect("#0e0d25", x - 30, 205, 56, 36);
    for (let i = -29; i < 26; i++) rect("#8371ad", x + i, 204 + rand(2), 1, 2);
    knight(ctx, x, 195, 2, "#ffbd49");
  }
}

export function knight(ctx, x, y, pixel, color) {
  const sprite = [
    "   rr    ",
    "  rr     ",
    "  wwwww  ",
    " wcccccc ",
    " wcddddw ",
    " wcdwdwd ",
    "  ccccc  ",
    " rrgggg  ",
    "rrcggggc ",
    "  gg gg  ",
    "  dd dd  ",
  ];
  const ink = {
    w: "#fff8d9",
    c: "#98b9dc",
    d: "#151332",
    r: "#ff554e",
    g: color,
  };
  const left = Math.round(x - pixel * 4.5),
    top = Math.round(y - pixel * 5.5);
  sprite.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === " ") continue;
      ctx.fillStyle = ink[row[i]];
      ctx.fillRect(
        left + i * pixel,
        top + j * pixel,
        Math.ceil(pixel),
        Math.ceil(pixel),
      );
    }
  });
}

export function wordmark(canvas) {
  const font = {
    M: [17, 27, 21, 21, 17, 17, 17],
    A: [14, 17, 17, 31, 17, 17, 17],
    Z: [31, 1, 2, 4, 8, 16, 31],
    E: [31, 16, 16, 30, 16, 16, 31],
    R: [30, 17, 17, 30, 20, 18, 17],
    I: [31, 4, 4, 4, 4, 4, 31],
    F: [31, 16, 16, 30, 16, 16, 16],
    T: [31, 4, 4, 4, 4, 4, 4],
  };
  const ctx = canvas.getContext("2d");
  for (const dy of [2, 1, 0]) {
    [..."MAZE RIFT"].forEach((ch, i) => {
      font[ch]?.forEach((row, y) => {
        ctx.fillStyle =
          dy === 2 ? "#130e31" : dy ? "#a64c52" : y < 4 ? "#fff4cf" : "#ffcb71";
        for (let x = 0; x < 5; x++)
          if (row & (16 >> x)) ctx.fillRect(i * 6 + x, y + dy, 1, 1);
      });
    });
  }
}
