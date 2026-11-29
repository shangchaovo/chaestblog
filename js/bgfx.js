import { createContours } from "./bg-contours.js?v=2026112808";
import { backgroundMode, createBackgroundClock } from "./bg-clock.js?v=2026112808";

const themes = { liquid: [0, .07], eye: [82 / 255, .06], ink: [1, .10] };

// The spring uses the closed-form critically damped solution, in CSS pixels and seconds.
function spring(value) {
  return { value, target: value, speed: 0 };
}

function advance(axis, dt) {
  const offset = axis.value - axis.target;
  const rate = 18;
  const slope = axis.speed + rate * offset;
  const decay = Math.exp(-rate * dt);
  axis.value = axis.target + (offset + slope * dt) * decay;
  axis.speed = (axis.speed - rate * slope * dt) * decay;
  if (Math.abs(axis.value - axis.target) < .001 && Math.abs(axis.speed) < .02) {
    axis.value = axis.target;
    axis.speed = 0;
    return false;
  }
  return true;
}

export function initBackground(scrollProgress, deskPinned) {
  const layer = document.querySelector(".atmosphere");
  const main = document.querySelector("main");
  if (!layer || !main || typeof ResizeObserver === "undefined" || !window.requestAnimationFrame) return;

  const root = document.documentElement;
  const query = value => window.matchMedia(value);
  const motion = query("(prefers-reduced-motion: reduce)");
  const transparency = query("(prefers-reduced-transparency: reduce)");
  const smallCoarse = query("(max-width: 760px) and (pointer: coarse)");
  const coarse = query("(pointer: coarse) and (hover: none)");
  const forced = query("(forced-colors: active), print");
  const connection = navigator.connection;
  const dock = document.getElementById("danmakuForm");
  const x = spring(0), y = spring(0), lamp = spring(0);
  let [ink, alpha] = themes[root.dataset.theme] || themes.liquid;
  let fromInk = ink, fromAlpha = alpha, toInk = ink, toAlpha = alpha;
  let themeElapsed = 400, introElapsed = 0;
  let width = 0, height = 0, left = 0, right = 0, maxScroll = 0, progress = 0;
  let onscreen = false, mode = "css", failed = false;
  let canvas, renderer, clock, ratio = 0, qualityScale = 1;
  let touchLamp, lastScroll = 0, stretch = 0;

  function draw(time, dt) {
    const seconds = Math.min(dt, 100) / 1000;
    const movingX = advance(x, seconds), movingY = advance(y, seconds), lighting = advance(lamp, seconds);
    themeElapsed = Math.min(400, themeElapsed + dt);
    const mix = themeElapsed / 400;
    ink = fromInk + (toInk - fromInk) * mix;
    alpha = fromAlpha + (toAlpha - fromAlpha) * mix;
    introElapsed = Math.min(1500, introElapsed + dt);
    const strength = root.dataset.theme === "eye" ? .6 : 1;
    // Decay in wall time, including the first frame after an idle period.
    const pull = stretch * Math.exp(-Math.max(0, time - lastScroll) / 130);
    if (pull < .002) stretch = 0;
    renderer.draw(x.value, y.value, lamp.value * strength, progress, introElapsed / 1500, ink, alpha, left, right, stretch ? pull * strength : 0);
    return movingX || movingY || lighting || stretch > 0 || themeElapsed < 400 || introElapsed < 1500;
  }

  function release() {
    clock?.dispose();
    canvas?.removeEventListener("webglcontextlost", fallback);
    renderer?.dispose();
    canvas?.remove();
    clock = renderer = canvas = null;
  }

  function fallback() {
    failed = true;
    mode = "css";
    release();
    input.abort();
    geometry.disconnect();
    visibility.disconnect();
    panels.disconnect();
    themeChanges.disconnect();
  }

  function wake() {
    if (mode === "live") clock?.wake();
  }

  function positionTouchLamp() {
    if (mode !== "touch" && !(mode === "live" && coarse.matches)) return;
    const reach = root.dataset.theme === "eye" ? .6 : 1;
    const horizontal = width * (.20 + progress * .60 * reach);
    const vertical = height * (.18 + progress * .66 * reach);
    if (touchLamp) {
      touchLamp.style.transform = `translate3d(${horizontal.toFixed(1)}px, ${vertical.toFixed(1)}px, 0)`;
    } else {
      x.target = horizontal;
      y.target = vertical;
      lamp.target = 1;
    }
  }

  function trackScroll(event) {
    if (mode !== "live" && mode !== "touch") return;
    const offset = window.scrollY;
    const next = scrollProgress(offset, maxScroll);
    const pinned = deskPinned(offset);
    if (next === progress && !(pinned && stretch)) return;
    if (event && mode === "live" && !pinned) {
      const now = performance.now();
      const elapsed = Math.max(8, Math.min(80, now - lastScroll));
      const speed = Math.abs(next - progress) * maxScroll / elapsed;
      stretch = Math.min(.48, speed * .11);
      lastScroll = now;
    } else {
      stretch = 0;
    }
    progress = next;
    if (event) positionTouchLamp();
    wake();
  }

  function measure() {
    const bounds = main.getBoundingClientRect();
    const w = layer.clientWidth, h = layer.clientHeight;
    const density = Math.min(window.devicePixelRatio || 1, 1.5) * qualityScale;
    if (width !== w || height !== h || ratio !== density) {
      ratio = density;
      width = w;
      height = h;
      if (renderer && width && height) renderer.resize(width, height, ratio);
    }
    left = bounds.left;
    right = bounds.right;
    maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
    trackScroll();
    positionTouchLamp();
    wake();
  }

  function syncMode() {
    if (failed) return;
    const next = backgroundMode({hidden: document.hidden, offscreen: !onscreen,
      panel: Boolean(document.querySelector('dialog[open]')) || Boolean(dock && !dock.hidden && !dock.classList.contains("is-collapsed")),
      reducedMotion: motion.matches, reducedTransparency: transparency.matches, smallCoarse: smallCoarse.matches,
      saveData: connection?.saveData, forcedColors: forced.matches});
    if (next === mode) return;
    stretch = lastScroll = 0;
    if (next !== "pause" && next !== "touch") { touchLamp?.remove(); touchLamp = null; }
    mode = next;
    if (mode === "css") {
      if (renderer) introElapsed = 1500;
      release();
      return;
    }
    if (mode === "pause") {
      clock?.pause();
      return;
    }
    if (mode === "touch") {
      if (renderer) { introElapsed = 1500; release(); }
      if (!touchLamp) {
        touchLamp = document.createElement("span");
        touchLamp.className = "touch-lamp";
        layer.append(touchLamp);
      }
      measure();
      return;
    }
    if (!renderer) {
      canvas = document.createElement("canvas");
      canvas.id = "bgfx";
      canvas.setAttribute("aria-hidden", "true");
      canvas.addEventListener("webglcontextlost", fallback, { once: true });
      renderer = createContours(canvas);
      if (!renderer) return fallback();
      layer.append(canvas);
      qualityScale = 1;
      const initialRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      clock = createBackgroundClock({ratio: initialRatio, draw, onQuality: quality => {
          qualityScale = quality / initialRatio;
          measure();
        }, onFallback: fallback});
      width = height = 0;
    }
    measure();
  }

  const input = new AbortController();
  const passive = { passive: true, signal: input.signal };
  document.addEventListener("pointermove", event => {
    if (mode !== "live" || event.pointerType === "touch") return;
    if (!lamp.value && !lamp.target) { x.value = event.clientX; y.value = event.clientY; }
    x.target = event.clientX;
    y.target = event.clientY;
    lamp.target = 1;
    wake();
  }, passive);
  function leave() { if (!coarse.matches) { lamp.target = 0; wake(); } }
  document.addEventListener("pointerleave", leave, passive);
  window.addEventListener("blur", leave, passive);
  window.addEventListener("scroll", trackScroll, passive);
  window.addEventListener("resize", measure, passive);
  window.addEventListener("pageshow", syncMode, passive);
  document.addEventListener("visibilitychange", syncMode, passive);
  document.addEventListener("toggle", syncMode, { capture: true, signal: input.signal });
  coarse.addEventListener("change", () => {
    if (coarse.matches) positionTouchLamp();
    else lamp.target = 0;
    wake();
  }, passive);
  for (const pref of [motion, transparency, smallCoarse, forced, connection]) pref?.addEventListener("change", syncMode, passive);

  const panels = new MutationObserver(syncMode);
  for (const dialog of document.querySelectorAll("dialog")) panels.observe(dialog, { attributes: true, attributeFilter: ["open"] });
  if (dock) panels.observe(dock, { attributes: true, attributeFilter: ["hidden", "class"] });
  const themeChanges = new MutationObserver(() => {
    const [nextInk, nextAlpha] = themes[root.dataset.theme] || themes.liquid;
    if (nextInk === toInk && nextAlpha === toAlpha) return;
    fromInk = ink;
    fromAlpha = alpha;
    toInk = nextInk;
    toAlpha = nextAlpha;
    themeElapsed = 0;
    positionTouchLamp();
    wake();
  });
  themeChanges.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  const geometry = new ResizeObserver(measure);
  geometry.observe(main);
  geometry.observe(root);
  const visibility = new IntersectionObserver(([entry]) => { onscreen = entry.isIntersecting; syncMode(); });
  visibility.observe(layer);
}
