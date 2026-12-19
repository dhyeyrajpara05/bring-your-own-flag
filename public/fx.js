/* BYOF motion kit: confetti, sparkles, count-ups, staggered entrances,
   a route loader and an animated confirm dialog. Plain JS, no CDN (CSP). */
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const colors = ["#e2ff04", "#ff402b", "#ff7ad9", "#7fd4ff", "#ffd166", "#fff3d9"];

/* ---------- confetti ---------- */
let canvas, ctx, bits = [], raf = 0;
function layer() {
  if (canvas) return;
  canvas = document.createElement("canvas");
  canvas.className = "fx-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  ctx = canvas.getContext("2d");
  const size = () => {
    const r = devicePixelRatio || 1;
    canvas.width = innerWidth * r;
    canvas.height = innerHeight * r;
    ctx.setTransform(r, 0, 0, r, 0, 0);
  };
  size();
  addEventListener("resize", size);
}
function frame() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  bits = bits.filter((b) => b.life > 0 && b.y < innerHeight + 40);
  for (const b of bits) {
    b.vy += b.g;
    b.vx *= b.drag;
    b.vy *= b.drag;
    b.x += b.vx;
    b.y += b.vy;
    b.r += b.vr;
    b.life--;
    ctx.save();
    ctx.globalAlpha = Math.min(1, b.life / 30);
    ctx.translate(b.x, b.y);
    ctx.rotate(b.r);
    ctx.fillStyle = b.c;
    if (b.kind === "star") star(b.s);
    else if (b.kind === "dot") {
      ctx.beginPath();
      ctx.arc(0, 0, b.s / 2, 0, 7);
      ctx.fill();
    } else ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2 + Math.abs(Math.sin(b.r * 3)) * b.s / 2);
    ctx.restore();
  }
  raf = bits.length ? requestAnimationFrame(frame) : 0;
  if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
}
function star(s) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? s / 4 : s;
    ctx.lineTo(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
  }
  ctx.fill();
}
function spawn(list) {
  if (calm()) return;
  layer();
  bits.push(...list);
  if (!raf) raf = requestAnimationFrame(frame);
}
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/* a two-cannon confetti blast from the bottom corners */
export function confetti(n = 160) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const left = i % 2,
      a = left ? rand(-1.35, -0.85) : rand(-2.3, -1.8),
      v = rand(13, 24);
    list.push({
      x: left ? -10 : innerWidth + 10,
      y: innerHeight * 0.85,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      g: 0.38,
      drag: 0.985,
      r: rand(0, 6),
      vr: rand(-0.25, 0.25),
      s: rand(7, 13),
      c: pick(colors),
      kind: pick(["rect", "rect", "dot", "star"]),
      life: rand(150, 230),
    });
  }
  spawn(list);
}
/* a little sparkle pop around an element or point */
export function sparkle(target, n = 22) {
  const r = target.getBoundingClientRect ? target.getBoundingClientRect() : { left: target.x, top: target.y, width: 0, height: 0 },
    x = r.left + r.width / 2,
    y = r.top + r.height / 2,
    list = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2),
      v = rand(3, 8);
    list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, g: 0.12, drag: 0.93, r: 0, vr: rand(-0.2, 0.2), s: rand(5, 9), c: pick(colors), kind: i % 3 ? "star" : "dot", life: rand(45, 70) });
  }
  spawn(list);
}

/* ---------- numbers count up when they appear ---------- */
export function countUp(root = document) {
  root.querySelectorAll(".metrics .num:not(.clock .num)").forEach((el) => {
    const end = Number(el.textContent);
    if (!Number.isFinite(end) || end <= 0 || el.dataset.counted || calm()) return;
    el.dataset.counted = 1;
    const t0 = performance.now(),
      ms = Math.min(1400, 500 + end * 40);
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(tick);
      else el.classList.add("landed");
    };
    el.textContent = "0";
    requestAnimationFrame(tick);
  });
}

/* ---------- staggered entrance for a list of elements ---------- */
export function stagger(els, step = 55, base = 0) {
  [...els].forEach((el, i) => {
    el.classList.remove("pop-in");
    el.style.setProperty("--d", base + i * step + "ms");
    void el.offsetWidth;
    el.classList.add("pop-in");
  });
}
/* reveal items as they scroll into view */
let seen;
export function reveal(root = document) {
  const els = root.querySelectorAll(".step, .rank.item, .tr:not(.th), details, .two .panel");
  if (!("IntersectionObserver" in window) || calm()) return;
  seen ||= new IntersectionObserver(
    (list) =>
      list.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add("seen");
        seen.unobserve(e.target);
      }),
    { threshold: 0.12 },
  );
  els.forEach((el, i) => {
    el.classList.add("reveal");
    el.style.setProperty("--d", (i % 6) * 70 + "ms");
    seen.observe(el);
  });
}

/* ---------- loader bar at the top while a page fetches ---------- */
let bar, slow;
export function loading(on) {
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "loadbar";
    document.body.append(bar);
  }
  clearTimeout(slow);
  if (on) {
    bar.className = "loadbar";
    void bar.offsetWidth;
    bar.className = "loadbar go";
  } else {
    bar.className = "loadbar go done";
    slow = setTimeout(() => (bar.className = "loadbar"), 450);
  }
}

/* ---------- animated confirm dialog (replaces window.confirm) ---------- */
export function ask(text, { yes = "Yes", no = "Cancel", danger = false, icon = "⚠️" } = {}) {
  return new Promise((done) => {
    const back = document.createElement("div");
    back.className = "modal-back";
    back.innerHTML =
      '<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="modal-text"><div class="modal-icon"></div><p id="modal-text"></p><div class="actions"><button type="button" class="alt" data-v="0"></button><button type="button" data-v="1"></button></div></div>';
    back.querySelector(".modal-icon").textContent = icon;
    back.querySelector("p").textContent = text;
    const [cancel, ok] = back.querySelectorAll("button");
    cancel.textContent = no;
    ok.textContent = yes;
    if (danger) ok.classList.add("danger-solid");
    const last = document.activeElement;
    const close = (v) => {
      back.classList.add("out");
      removeEventListener("keydown", key);
      setTimeout(() => back.remove(), calm() ? 0 : 180);
      last?.focus?.();
      done(v);
    };
    const key = (e) => {
      if (e.key === "Escape") close(false);
      if (e.key === "Tab") {
        e.preventDefault();
        (document.activeElement === ok ? cancel : ok).focus();
      }
    };
    back.onclick = (e) => {
      const b = e.target.closest("[data-v]");
      if (b) close(b.dataset.v === "1");
      else if (e.target === back) close(false);
    };
    addEventListener("keydown", key);
    document.body.append(back);
    ok.focus();
  });
}

/* ---------- a big stamp pop-up for wins ---------- */
export function stamp(title, sub = "", ms = 2300) {
  const el = document.createElement("div");
  el.className = "stamp-pop";
  el.setAttribute("role", "status");
  el.innerHTML = "<div><b></b><span></span></div>";
  el.querySelector("b").textContent = title;
  el.querySelector("span").textContent = sub;
  document.body.append(el);
  confetti(120);
  const bye = () => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 300);
  };
  el.onclick = bye;
  setTimeout(bye, ms);
}

/* ---------- gentle 3D tilt on hover for sticker cards ---------- */
export function tilt(root = document) {
  if (calm() || !matchMedia("(hover: hover)").matches) return;
  root.querySelectorAll(".metrics div, .card, .step").forEach((el) => {
    el.onpointermove = (e) => {
      const r = el.getBoundingClientRect(),
        x = (e.clientX - r.left) / r.width - 0.5,
        y = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--rx", (-y * 8).toFixed(2) + "deg");
      el.style.setProperty("--ry", (x * 10).toFixed(2) + "deg");
      el.classList.add("tilting");
    };
    el.onpointerleave = () => {
      el.classList.remove("tilting");
      el.style.removeProperty("--rx");
      el.style.removeProperty("--ry");
    };
  });
}
