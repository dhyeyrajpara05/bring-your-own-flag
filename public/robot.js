/* Byte, the BYOF robot who lives by the footer.
   Eyes follow the pointer, he blinks, naps when you go quiet, and chats when clicked.
   Easter eggs: click him 5 times fast, type the Konami code, or type "flag" anywhere. */
import { confetti, sparkle, stamp } from "./fx.js";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const bot = document.querySelector(".bot"),
  zone = document.querySelector(".bot-zone"),
  say = document.querySelector(".bot-say");

const lines = [
  "Beep boop. Test your challenge from scratch before you submit it. Future you says thanks.",
  "Hot tip: keep answers out of filenames. I’ve seen things. 👀",
  "My favourite category? Misc. Nobody can tell me what to do.",
  "A good challenge has one clear ‘aha’. Five ‘ahas’ is a headache.",
  "I tried to brute-force a hug once. Got rate-limited. 🥲",
  "Write the walkthrough like the reviewer has had zero coffee.",
  "Real names? Real data? Real credentials? Nope, nope and nope. Invent them.",
  "If your flag has spaces in it, I will beep at you disapprovingly.",
  "I run on chai and stack traces. ☕",
  "Psst. There are secrets around here. Try being persistent. 🕹️",
];
let tip = Math.floor(Math.random() * lines.length),
  hush,
  clicks = [],
  awake = Date.now(),
  busy = 0;

function speak(text, ms = 4200) {
  clearTimeout(hush);
  say.hidden = false;
  say.textContent = text;
  say.classList.remove("pop");
  void say.offsetWidth;
  say.classList.add("pop");
  hush = setTimeout(() => (say.hidden = true), ms);
}
function play(cls, ms) {
  bot.classList.remove(cls);
  void bot.offsetWidth;
  bot.classList.add(cls);
  setTimeout(() => bot.classList.remove(cls), ms);
}

/* he wakes up and peeks out when the footer scrolls into view */
if ("IntersectionObserver" in window)
  new IntersectionObserver(([e]) => zone.classList.toggle("up", e.isIntersecting), { threshold: 0.2 }).observe(zone);
else zone.classList.add("up");

/* eyes follow the pointer */
const pupils = [...bot.querySelectorAll(".bot-pupil")];
addEventListener("pointermove", (e) => {
  wake();
  if (calm()) return;
  const r = bot.getBoundingClientRect(),
    dx = e.clientX - (r.left + r.width / 2),
    dy = e.clientY - (r.top + r.height * 0.4),
    d = Math.hypot(dx, dy) || 1,
    k = Math.min(1, d / 300) * 4;
  pupils.forEach((p) => (p.style.transform = "translate(" + ((dx / d) * k).toFixed(1) + "px," + ((dy / d) * k).toFixed(1) + "px)"));
});

/* blink now and then, nap after 25s of nothing */
(function blink() {
  if (!bot.classList.contains("sleepy")) play("blink", 180);
  setTimeout(blink, 2500 + Math.random() * 3500);
})();
function wake() {
  awake = Date.now();
  if (bot.classList.contains("sleepy")) {
    bot.classList.remove("sleepy");
    speak("Huh? I wasn’t asleep. I was… compiling. 😳", 2600);
  }
}
setInterval(() => {
  if (Date.now() - awake > 25000 && !bot.classList.contains("sleepy")) bot.classList.add("sleepy");
}, 3000);
addEventListener("keydown", wake);
addEventListener("scroll", wake, { passive: true });

/* click to chat; five quick clicks overheats him */
bot.addEventListener("click", () => {
  wake();
  const now = Date.now();
  if (now < busy) return;
  clicks = clicks.filter((t) => now - t < 2500).concat(now);
  if (clicks.length >= 5) {
    clicks = [];
    busy = now + 2200;
    play("overheat", 1600);
    speak("SYSTEM OVERHEAT 🔥 …just kidding. You found my secret. Achievement unlocked: Bot Botherer 🏅", 6000);
    setTimeout(() => confetti(150), 500);
    try {
      localStorage.setItem("byof-bot", "found");
    } catch {}
    return;
  }
  play("hop", 500);
  sparkle(bot, 10);
  speak(lines[tip++ % lines.length]);
});
bot.addEventListener("pointerenter", () => play("wave", 900));

/* keyboard easter eggs: Konami code, or type "flag" / "byte" outside a text box */
const konami = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
let keys = [],
  typed = "";
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  keys = keys.concat(e.key.length === 1 ? e.key.toLowerCase() : e.key).slice(-konami.length);
  if (keys.join() === konami.join()) {
    keys = [];
    party();
    return;
  }
  if (e.key.length !== 1) return;
  typed = (typed + e.key.toLowerCase()).slice(-6);
  if (typed.endsWith("flag")) {
    typed = "";
    play("hop", 500);
    speak("Whoa, keep it down! Flags go in the private step, not in my ear. 🤫🚩");
  } else if (typed.endsWith("byte")) {
    typed = "";
    play("wave", 900);
    speak("That’s me! Byte, unit 0x42. Pleased to meet you. 🤖");
  }
});
function party() {
  document.body.classList.add("party");
  play("dance", 6000);
  speak("The Konami code?! You absolute legend. PARTY MODE 🪩", 6000);
  stamp("Party mode", "Konami code accepted. Byte is dancing.", 2600);
  setTimeout(() => document.body.classList.remove("party"), 6000);
}

/* returning finders get a nod */
try {
  if (localStorage.getItem("byof-bot") === "found") setTimeout(() => zone.classList.contains("up") && speak("Oh hey, Bot Botherer. Welcome back. 🏅", 3000), 4000);
} catch {}
