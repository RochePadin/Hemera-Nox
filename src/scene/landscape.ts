import { current, eventAt, light } from "./designs";
import type { Playhead } from "./view";

const { sin, cos, PI } = Math;
const tau = 2 * PI;
type Brush = CanvasRenderingContext2D;

// Stable seeds keep each crest, star and wing on its own path.
function seed(i: number) {
  const v = sin(i * 91.783) * 3137.213;
  return v - Math.floor(v);
}

function oval(c: Brush, x: number, y: number, rx: number, ry: number) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, tau);
  c.fill();
}

function cloud() {
  const sprite = document.createElement("canvas");
  sprite.width = 512;
  sprite.height = 160;
  const c = sprite.getContext("2d");
  if (!c) return sprite;
  c.scale(1, 0.5);
  for (let i = 0; i < 62; i++) {
    const x = 80 + 350 * seed(i),
      y = 160 + 98 * seed(i + 88);
    const r = 32 + 46 * seed(i + 100);
    const gradient = c.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, "#fff8eac2");
    gradient.addColorStop(1, "#ffdae000");
    c.fillStyle = gradient;
    oval(c, x, y, r, r);
  }
  return sprite;
}

function flock(c: Brush, age: number, cycle: number, w: number, h: number) {
  const a = age / 5.9;
  if (a >= 1) return;
  c.save();
  c.globalAlpha *= Math.min(1, a * 8, (1 - a) * 7);
  c.fillStyle = "#352d38";
  const unit = Math.min(1.15, w / 690 + 0.25, h / 690);
  const left = cycle % 2 === 1;
  const phone = w <= 740 && w < h;
  c.translate(
    w *
      (phone
        ? left
          ? 1.08 - a * 1.16
          : a * 1.16 - 0.08
        : left
          ? 1.08 - a * 0.68
          : 0.405 + a * 0.675),
    h * ((phone ? 0.472 : 0.225) + 0.034 * sin(5 * a + cycle)),
  );
  c.scale(left ? -unit : unit, unit);
  for (let i = 0; i < 6; i++) {
    c.save();
    c.translate(
      -i * 27 + 12 * sin(i + age),
      i % 2 ? 20 + i * 6 : -i * 6 + 5 * cos(2 * age + i),
    );
    const size = 1 - 0.09 * i;
    c.scale(size, size);
    c.rotate(-0.18 + sin(age + i) * 0.14);
    const beat =
      sin(age * (7.5 + seed(i)) + i * 2) * (0.6 + 0.4 * cos(age * 2 + i));
    const tip = 12 * beat - 2,
      joint = tip * 0.58 - 3;
    c.beginPath();
    c.moveTo(-16, tip);
    c.quadraticCurveTo(-7, joint - 4, 0, -0.5);
    c.quadraticCurveTo(8, joint - 4, 16, tip - 1);
    c.quadraticCurveTo(8, joint, 0, 2);
    c.quadraticCurveTo(-7, joint, -16, tip);
    c.fill();
    oval(c, 0, 0, 3.5, 1.3);
    c.restore();
  }
  c.restore();
}

function splash(c: Brush, x: number, y: number, t: number, scale: number) {
  if (t < 0 || t > 2.4) return;
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.strokeStyle = c.fillStyle = "#fff3d6";
  c.globalAlpha *= 1 - t / 2.4;
  for (let j = 0; j < 3; j++) {
    const r = t * 28 - j * 8;
    if (r <= 0) continue;
    c.beginPath();
    c.ellipse(0, 0, r, r * 0.14, 0, 0, tau);
    c.stroke();
  }
  for (let j = 0; j < 22; j++) {
    const height = (66 + seed(j) * 117) * t - 290 * t * t;
    if (height > 0) oval(c, (seed(j + 24) - 0.5) * 112 * t, -height, 1, 1.6);
  }
  c.restore();
}

function jump(c: Brush, age: number, x: number, y: number, scale: number) {
  const u = age / 0.82;
  if (u < 0 || age > 3.3) return;
  splash(c, x, y, age, scale * 0.67);
  splash(c, x + scale * 111, y, age - 0.82, scale);
  if (u > 1) return;
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.beginPath();
  c.rect(-30, -130, 180, 131);
  c.clip();
  c.translate(111 * u, -4 * 55 * u * (1 - u));
  c.rotate(Math.atan2(220 * (2 * u - 1), 111));
  const tail = sin(19 * u) * 4;
  const glint = c.createLinearGradient(0, -6, 0, 6);
  glint.addColorStop(0, "#4d4059");
  glint.addColorStop(0.43, "#d79981");
  glint.addColorStop(0.7, "#ffe4b3");
  glint.addColorStop(1, "#603b4b");
  c.fillStyle = glint;
  c.beginPath();
  c.moveTo(17, 0);
  c.quadraticCurveTo(9, -6, 3, -4.5);
  c.lineTo(-4, -8);
  c.lineTo(-3, -4);
  c.lineTo(-12, tail - 1.4);
  c.lineTo(-21, tail - 6);
  c.lineTo(-18, tail);
  c.lineTo(-21, tail + 6);
  c.lineTo(-12, tail + 1.4);
  c.quadraticCurveTo(8, 9, 17, 0);
  c.fill();
  c.fillStyle = "#392739";
  oval(c, 12, -1, 1, 1);
  c.restore();
}

function meteor(c: Brush, t: number, w: number, h: number) {
  if (t < 0 || t > 1.35) return;
  const x = w * (0.91 - t * 0.36),
    y = h * (0.115 + t * 0.2);
  c.save();
  c.globalAlpha *= sin((t * PI) / 1.35);
  const glow = c.createLinearGradient(x, y, x + 0.105 * w, y - 0.058 * h);
  glow.addColorStop(0, "#fff8d9");
  glow.addColorStop(1, "#ffecbb00");
  c.strokeStyle = glow;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + 0.105 * w, y - 0.058 * h);
  c.stroke();
  c.fillStyle = "#fffde3";
  oval(c, x, y, 2.2, 2.2);
  c.restore();
}

export function landscape(
  canvas: HTMLCanvasElement,
  head: Playhead,
  full: boolean,
) {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  const c = context;
  const veil = cloud();
  let w = 0,
    h = 0;
  const resize = new ResizeObserver(() => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    const density = Math.min(1.5, devicePixelRatio, 1600 / w);
    canvas.width = w * density;
    canvas.height = h * density;
    c.setTransform(density, 0, 0, density, 0, 0);
    if (head.paused) paint();
  });
  resize.observe(canvas);
  let seconds = 0,
    frame = 0,
    last = 0;
  let aim = 0,
    drift = 0;
  function point(e: PointerEvent) {
    if (e.pointerType === "mouse") aim = e.clientX / innerWidth - 0.5;
  }
  if (full) window.addEventListener("pointermove", point);

  function draw(now: number) {
    frame = requestAnimationFrame(draw);
    const elapsed = now - last;
    if (!w || !h || elapsed < (full ? 32 : 64)) return;
    seconds += Math.min(elapsed, 90) / 1000;
    last = now;
    drift += (aim - drift) * 0.09;
    paint();
  }
  function paint() {
    const t = head.value;
    const { day, dusk, night } = light(t);
    const { age, cycle } = eventAt(seconds);
    const glowTime = age - 2.1;
    if (
      full &&
      !head.paused &&
      (head.glint || (glowTime > 0 && glowTime < 2.2))
    ) {
      head.glint = glowTime > 0 && glowTime < 2.2 ? glowTime / 2.2 : 0;
      head.frames.dispatchEvent(new Event("draw"));
    }
    const phone = w <= 740 && w < h;
    const horizon = h * (phone ? 0.79 : 0.74);
    const s = seconds * (full ? 1 : 0.56);
    c.clearRect(0, 0, w, h);
    c.save();
    c.globalAlpha = (0.19 + 0.12 * dusk - 0.1 * night) * (full ? 1 : 0.6);
    // The distant bank moves more slowly than the mist at the waterline.
    for (let i = 0; i < 7; i++) {
      const x =
        (((0.2 + i * 0.256 + s * (0.006 + 0.001 * i)) % 1.7) - 0.65) * w;
      c.drawImage(
        veil,
        x + drift * 12,
        (0.095 + 0.22 * seed(i + 4)) * h,
        w * 0.6,
        h * (0.12 + 0.1 * seed(i + 8)),
      );
    }
    c.globalAlpha = 0.11 + 0.1 * day;
    for (let i = 0; i < 4; i++) {
      const x = (((0.05 + i * 0.43 + s * 0.016) % 1.65) - 0.58) * w;
      c.drawImage(
        veil,
        x + drift * 23,
        horizon - 0.098 * h,
        w * 0.57,
        h * 0.088,
      );
    }
    c.restore();

    // Perspective compression near the horizon, with crossed travelling waves.
    const sun = phone ? 0.345 : 0.63;
    const count = phone || !full ? 245 : 635;
    const reflection =
      "rgb(" +
      Math.round(255 - 69 * night) +
      " " +
      Math.round(243 - 36 * night) +
      " " +
      Math.round(214 + 41 * night) +
      ")";
    for (let i = 0; i < count; i++) {
      const z = seed(i + 22);
      const x = seed(i + 8);
      const wave = s * 2.4 + z * 54 + x * 28;
      const crest =
        0.5 + 0.5 * sin(wave + 1.4 * sin(42 * x - 1.65 * s + z * 13));
      const width = (0.7 + z) * (0.32 + crest) * w * 0.009;
      const glow = Math.exp(-Math.abs(x - sun + 0.042 * sin(wave * 0.4)) * 10);
      const y = horizon + (h - horizon) * (0.035 + z * z) + 2.8 * z * sin(wave);
      c.globalAlpha = (0.052 + 0.58 * glow + 0.045 * night) * crest;
      c.fillStyle = i % 5 === 1 ? "#302441" : reflection;
      const cx = x * w + drift * 26 + sin(s * 1.2 + x * 50) * 7;
      const bend = cos(wave) * z * 2.8;
      const height = 0.55 + z * 1.95;
      c.beginPath();
      c.moveTo(cx - width, y);
      c.bezierCurveTo(
        cx - width * 0.4,
        y + bend - height,
        cx + width * 0.3,
        y - bend - height,
        cx + width,
        y,
      );
      c.bezierCurveTo(
        cx + width * 0.3,
        y - bend,
        cx - width * 0.4,
        y + bend,
        cx - width,
        y,
      );
      c.fill();
    }
    c.globalAlpha = 1;
    if (!full) return;
    const progress = current(t);
    const phase = progress % 1;
    const release = sin(PI * Math.min(1, phase / 0.56));
    const landing = Math.max(0, (phase - 0.46) / 0.54);
    const moonlight = progress > 1 ? sin(PI * landing) : 0;
    if (phase > 0) {
      const x = w * (phone ? 0.5 : 0.716);
      const y = horizon + 0.085 * h;
      const radius = Math.min(w * 0.39, h * 0.25);
      c.save();
      c.translate(x, y);
      c.scale(1, 0.14);
      const color = progress < 1 ? "#ffbd84" : "#d8caff";
      const wash = c.createRadialGradient(0, 0, 0, 0, 0, radius);
      wash.addColorStop(0, color);
      wash.addColorStop(1, color + "00");
      c.fillStyle = wash;
      c.globalAlpha = 0.72 * sin(PI * landing) + 0.45 * release;
      oval(c, 0, 0, radius, radius);
      c.restore();
      const ripple = progress > 1 && phase < 0.46 ? phase / 0.46 : landing;
      for (const offset of [0, 0.14, 0.28]) {
        const u = (ripple - offset) / (1 - offset);
        if (u <= 0) continue;
        c.globalAlpha = 0.76 * sin(PI * u);
        c.strokeStyle = color;
        c.beginPath();
        c.ellipse(x, y, radius * u, radius * u * 0.105, 0, 0, tau);
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    if (day > 0.001) {
      c.globalAlpha = day * 0.91;
      flock(c, age, cycle, w, h);
    }
    if (dusk > 0.001) {
      c.globalAlpha = dusk;
      const size = phone ? 0.65 : Math.min(1.1, w / 1100);
      const x = w * (phone ? 0.055 : 0.435 + 0.03 * seed(cycle));
      jump(c, age - 0.68, x, h * 0.838, size);
      jump(c, age - 1.11, x + size * 43, h * 0.865, size * 0.72);
    }
    if (night > 0.001) {
      if (moonlight > 0) {
        c.globalAlpha = 0.2 * moonlight;
        c.drawImage(
          veil,
          w * (phone ? -0.1 : 0.39),
          h * 0.04,
          w * (phone ? 1.2 : 0.65),
          h * 0.49,
        );
      }
      c.globalAlpha = night;
      meteor(c, age - 1.3, w, h);
      for (let i = 0; i < 104; i++) {
        const blink = 0.5 + 0.5 * sin(s * 1.9 + 13 * i);
        c.globalAlpha = Math.min(
          1,
          night * (0.15 + 0.72 * blink + 0.45 * moonlight),
        );
        c.fillStyle = "#fff7d6";
        oval(
          c,
          w * seed(i) + drift * 6,
          h * (0.1 + 0.385 * seed(i + 112)),
          0.53 + blink * 0.66 + 0.48 * moonlight,
          0.53 + blink * 0.66 + 0.48 * moonlight,
        );
      }
      for (let i = 0; i < 55; i++) {
        c.globalAlpha = night * 0.6 * (0.5 + 0.5 * sin(i * 2 + s * 3));
        c.fillStyle = "#7defea";
        oval(
          c,
          w * seed(i + 211) + sin(s + i) * 11,
          horizon + (h - horizon) * seed(i + 201),
          1.3 + 2 * seed(i + 22),
          0.77,
        );
      }
    }
    for (let i = 0; i < 35; i++) {
      const x = w * seed(i + 39) + sin(i + s * 0.6) * 32 + drift * 46;
      const y = h * seed(i + 84);
      c.globalAlpha =
        (day * 0.7 + night) * (0.51 + 0.48 * sin(s * 1.63 + i * 6.7));
      c.fillStyle = night > 0.5 ? "#ffe294" : "#dc9e4c";
      const py =
        (y * 0.74 + sin(s + i) * 12) * day +
        (horizon - y * 0.17 + sin(s + i) * 10) * (1 - day);
      const r = 0.8 + seed(i + 9) * 1.2;
      oval(c, x, py, r, r);
      c.globalAlpha *= 0.18;
      oval(c, x, py, r * 3, r * 3);
      if (dusk > 0.001 && i < 12) {
        c.save();
        c.globalAlpha = 0.8 * dusk;
        c.translate(x, ((y + s * (17 + i)) % (h + 40)) - 20);
        c.rotate(i + s * 0.83);
        c.fillStyle = i % 2 ? "#c77476" : "#ffc5af";
        c.beginPath();
        c.moveTo(-6, 0);
        c.bezierCurveTo(-3, -6, 3, -4, 6, 0);
        c.bezierCurveTo(3, 5, -4, 3, -6, 0);
        c.fill();
        c.restore();
      }
    }
    c.globalAlpha = 1;
  }
  function run() {
    cancelAnimationFrame(frame);
    if (!document.hidden && head.visible && !head.paused) {
      last = performance.now();
      frame = requestAnimationFrame(draw);
    }
  }
  // Scrolling still changes chapters when the scenery clock is paused.
  const redraw = () => {
    if (head.paused && head.visible && w && h) paint();
  };
  head.frames.addEventListener("draw", redraw);
  head.frames.addEventListener("visibility", run);
  run();
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    head.frames.removeEventListener("draw", redraw);
    head.frames.removeEventListener("visibility", run);
    window.removeEventListener("pointermove", point);
    head.glint = 0;
  };
}
