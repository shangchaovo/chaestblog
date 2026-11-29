import { initHeroMotion } from "./hero.js?v=2026112808";
import { initGlass, refreshGlass } from "./glass.js?v=2026112808";
import { initBackground } from "./bgfx.js?v=2026112808";

// A shared, event-driven spring loop. Idle pages use CSS/WAAPI, not a JS ticker.
let started = false;
let revealObserver;
let visibilityObserver;
const observed = new WeakSet();
const revealAnimations = new Map();
const moving = new Set();
const springs = new WeakMap();
let frame = 0;
let previousTime = 0;
let reduce;
let fine;
let hovered;
let board;
let boardPointer;
let boardFrame = 0;
let magnet;
let sceneSpring;
let sceneElement;
let sceneBounds;
let deskChapter;
let deskStart = 0;
let deskProgress = -1;
const deskTravel = 360;
let indicator;
let indicatorSpring;
let progress;
let scrollFrame = 0;
let pressed;
const pressAnimations = new Map();

function animatePress(element, keyframes, options) {
  pressAnimations.get(element)?.cancel();
  const animation = element.animate(keyframes, options);
  pressAnimations.set(element, animation);
  animation.finished.then(() => {
    if (pressAnimations.get(element) === animation && options.fill !== "forwards") pressAnimations.delete(element);
  }).catch(() => {});
}

function releasePress() {
  if (!pressed) return;
  const { element } = pressed;
  pressed = null;
  const scale = getComputedStyle(element).scale;
  animatePress(element, [{ scale: scale === "none" ? "1" : scale }, { scale: "1.025 .985", offset: .5 }, { scale: ".997 1.003", offset: .75 }, { scale: "1" }], { duration: 520, easing: "cubic-bezier(.2,.7,.2,1)" });
}

function cancelPress() {
  pressed = null;
  for (const animation of pressAnimations.values()) animation.cancel();
  pressAnimations.clear();
}

function wake(spring) {
  moving.add(spring);
  if (!frame && !document.hidden && !reduce.matches) {
    previousTime = performance.now();
    frame = requestAnimationFrame(step);
  }
}

function springFor(element, size, paint, speed = 20) {
  let spring = springs.get(element);
  if (!spring) {
    spring = { element, value: Array(size).fill(0), target: Array(size).fill(0), velocity: Array(size).fill(0), paint, speed };
    springs.set(element, spring);
  }
  return spring;
}

function step(time) {
  frame = 0;
  const dt = Math.min((time - previousTime) / 1000, .034);
  previousTime = time;
  for (const spring of moving) {
    if (!spring.element.isConnected) { moving.delete(spring); continue; }
    let settled = true;
    const decay = Math.exp(-spring.speed * dt);
    for (let i = 0; i < spring.value.length; i++) {
      const difference = spring.value[i] - spring.target[i];
      const c = spring.velocity[i] + spring.speed * difference;
      spring.value[i] = spring.target[i] + (difference + c * dt) * decay;
      spring.velocity[i] = (spring.velocity[i] - spring.speed * c * dt) * decay;
      if (Math.abs(spring.value[i] - spring.target[i]) > .01 || Math.abs(spring.velocity[i]) > .02) settled = false;
    }
    if (settled) {
      spring.value = [...spring.target];
      spring.velocity.fill(0);
      moving.delete(spring);
    }
    spring.paint(spring.value);
  }
  if (moving.size && !document.hidden && !reduce.matches) frame = requestAnimationFrame(step);
}

function reset(spring) {
  if (!spring) return;
  spring.target.fill(0);
  wake(spring);
}

function leaveSurface() {
  if (!hovered) return;
  hovered.element.classList.remove("is-pointed");
  reset(hovered.tilt);
  hovered = null;
}

function followSurface(element, event, movingCard = false) {
  if (hovered?.element !== element) {
    leaveSurface();
    let sheen = element.querySelector(":scope > .glass-sheen");
    if (!sheen) {
      sheen = document.createElement("span");
      sheen.className = "glass-sheen";
      sheen.setAttribute("aria-hidden", "true");
      element.append(sheen);
      const caustic = document.createElement("span");
      caustic.className = "glass-caustic";
      caustic.setAttribute("aria-hidden", "true");
      element.append(caustic);
    }
    const light = springFor(sheen, 2, ([x,y]) => { sheen.style.transform = `translate3d(${x - 190}px,${y - 190}px,0)`; }, 24);
    const tilt = springFor(element, 2, ([x,y]) => {
      element.style.transform = Math.abs(x) + Math.abs(y) < .001 ? "" : `perspective(900px) rotateX(${y}deg) rotateY(${x}deg) scale(${1 + Math.abs(x) * .003},${1 + Math.abs(y) * .003})`;
    });
    hovered = { element, bounds: element.getBoundingClientRect(), light, tilt };
    const x = event.clientX - hovered.bounds.left;
    const y = event.clientY - hovered.bounds.top;
    light.value = [x,y];
    element.classList.add("is-pointed");
  }
  if (movingCard) hovered.bounds = element.getBoundingClientRect();
  const { bounds, light, tilt } = hovered;
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  light.target[0] = x;
  light.target[1] = y;
  tilt.target[0] = Math.max(-.5, Math.min(.5, x / bounds.width - .5)) * 7;
  tilt.target[1] = Math.max(-.5, Math.min(.5, .5 - y / bounds.height)) * 6;
  if (movingCard) light.paint(light.target);
  else wake(light);
  wake(tilt);
}

// The belt keeps moving under a stationary mouse, including the gap between cards.
function trackBoardPointer() {
  boardFrame = 0;
  if (!boardPointer || document.hidden || reduce.matches || !fine.matches || !document.body.classList.contains("marquee-on")) return;
  const target = document.elementFromPoint(boardPointer.clientX, boardPointer.clientY);
  if (!board.contains(target)) { boardPointer = null; leaveSurface(); return; }
  const card = target.closest(".card");
  if (card) followSurface(card, boardPointer, true); else leaveSurface();
  if (!document.body.classList.contains("marquee-paused") && (!board.matches(":focus-within") || document.body.classList.contains("marquee-steering"))) {
    boardFrame = requestAnimationFrame(trackBoardPointer);
  }
}

function queueBoardPointer() {
  if (boardPointer && !boardFrame) boardFrame = requestAnimationFrame(trackBoardPointer);
}

function movePointer(event) {
  if (reduce.matches || !fine.matches || event.pointerType === "touch" || document.body.classList.contains("admin")) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const surface = target.closest(".card, .note, .sector, .contact, .scene-chip, .avatar-frame, .rss-entry, .archive-item");
  if (board?.contains(target) && document.body.classList.contains("marquee-on")) {
    boardPointer = event;
    queueBoardPointer();
  } else {
    boardPointer = null;
    if (surface) followSurface(surface, event); else leaveSurface();
  }

  const button = target.closest(".hero-actions .btn, .hero-link, .marquee-toggle, .palette-entry, .dock-toggle");
  if (magnet?.element !== button) {
    reset(magnet?.spring);
    magnet = button ? { element: button, bounds: button.getBoundingClientRect(), spring: springFor(button, 2, ([x,y]) => {
      button.style.transform = Math.abs(x) + Math.abs(y) < .001 ? "" : `translate3d(${x}px,${y}px,0)`;
    }, 24) } : null;
  }
  if (magnet) {
    magnet.spring.target = [(event.clientX - magnet.bounds.left - magnet.bounds.width / 2) * .12, (event.clientY - magnet.bounds.top - magnet.bounds.height / 2) * .18];
    wake(magnet.spring);
  }

  if (sceneSpring && target.closest(".liquid-scene")) {
    const bounds = sceneBounds || (sceneBounds = sceneElement.getBoundingClientRect());
    sceneSpring.target = [(event.clientX - bounds.left - bounds.width / 2) / bounds.width * 12, (bounds.top + bounds.height / 2 - event.clientY) / bounds.height * 10];
    wake(sceneSpring);
  } else reset(sceneSpring);

  const link = target.closest(".nav-links a");
  if (link && indicator) {
    indicator.style.opacity = "1";
    const width = link.offsetWidth;
    if (!indicatorSpring) {
      indicatorSpring = springFor(indicator, 2, ([x,w]) => { indicator.style.transform = `translate3d(${x}px,0,0) scaleX(${w})`; }, 25);
      indicator.style.width = "1px";
      indicator.style.transformOrigin = "left";
      indicatorSpring.value = [link.offsetLeft, width];
    }
    indicatorSpring.target = [link.offsetLeft, width];
    wake(indicatorSpring);
  } else if (indicator) indicator.style.opacity = "0";
}

function clearPointer() {
  leaveSurface();
  reset(magnet?.spring);
  magnet = null;
  reset(sceneSpring);
  sceneBounds = null;
  if (indicator) indicator.style.opacity = "0";
}

function reveal(entries) {
  let stagger = 0;
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const node = entry.target;
    revealObserver.unobserve(node);
    const animation = revealAnimations.get(node);
    if (!animation) continue;
    animation.effect.updateTiming({ delay: Math.min(stagger++ * 45, 90) });
    animation.play();
  }
}

export function refreshMotion() {
  if (!started) return;
  refreshGlass();
  measureDesk();
  if (document.body.classList.contains("admin")) { boardPointer = null; clearPointer(); cancelPress(); }
  for (const [node, animation] of revealAnimations) if (!node.isConnected) animation.cancel();
  // Retire detached admin/content renders without keeping old nodes alive.
  for (const item of moving) if (!item.element.isConnected) moving.delete(item);
  document.querySelectorAll(".section-head, .board-marquee, .repo-list, .note, .sector, .contact, .archive-note, .rss-entry").forEach((node) => {
    if (!observed.has(node)) {
      observed.add(node);
      // Prepare only content below the fold. Already-painted content stays visible.
      if (!reduce.matches && node.getBoundingClientRect().top >= window.innerHeight) {
        const animation = node.animate([
          { opacity: 0, translate: "0 12px" },
          { opacity: 1, translate: "0 0" },
        ], { duration: 340, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" });
        animation.pause();
        animation.currentTime = 0;
        revealAnimations.set(node, animation);
        animation.finished.finally(() => revealAnimations.delete(node)).catch(() => {});
        revealObserver.observe(node);
      }
      if (node.matches(".board-marquee")) visibilityObserver.observe(node);
    }
  });
}

function paintDesk() {
  if (!deskChapter?.classList.contains("desk-scroll")) return;
  const position = Math.min(1, Math.max(0, (window.scrollY - deskStart) / deskTravel));
  if (position === deskProgress) return;
  deskProgress = position;
  deskChapter.style.setProperty("--desk-progress", position.toFixed(4));
}

// Remove the sticky desk's travel from both axes so forward and reverse scrolling agree.
function backgroundProgress(scrollY, maxScroll) {
  const y = Math.min(maxScroll, Math.max(0, scrollY));
  if (!deskChapter?.classList.contains("desk-scroll")) return maxScroll ? y / maxScroll : 0;
  const start = Math.min(maxScroll, Math.max(0, deskStart));
  const end = Math.min(maxScroll, Math.max(start, deskStart + deskTravel));
  const distance = maxScroll - (end - start);
  return distance ? (y - Math.max(0, Math.min(y, end) - start)) / distance : 0;
}

function deskPinned(scrollY) {
  return deskChapter?.classList.contains("desk-scroll") && scrollY >= deskStart && scrollY <= deskStart + deskTravel;
}

function measureDesk() {
  if (!deskChapter) return;
  const header = document.querySelector(".nav");
  const top = header.offsetHeight + parseFloat(getComputedStyle(header).top) + 12;
  const wideDesk = !reduce.matches && window.innerWidth >= 900 && !document.body.classList.contains("admin") &&
    document.getElementById("sceneApps").childElementCount === 5;
  // Measure the final column widths before deciding whether the whole desk can stay on screen.
  deskChapter.classList.toggle("desk-layout", wideDesk);
  const enabled = wideDesk && deskChapter.firstElementChild.offsetHeight + top + 12 <= window.innerHeight;
  deskChapter.classList.toggle("desk-scroll", enabled);
  deskProgress = -1;
  if (enabled) {
    deskChapter.style.setProperty("--desk-top", `${top}px`);
    deskChapter.style.setProperty("--desk-travel", `${deskTravel}px`);
    deskStart = deskChapter.getBoundingClientRect().top + window.scrollY - top;
    paintDesk();
  }
}

function syncPreference() {
  clearPointer();
  cancelPress();
  if (reduce.matches) {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const item of moving) {
      item.value.fill(0);
      item.velocity.fill(0);
      item.target.fill(0);
      item.paint(item.value);
    }
    moving.clear();
    for (const animation of revealAnimations.values()) animation.cancel();
    document.documentElement.classList.remove("hero-enter");
  }
  measureDesk();
}

function observeWatchLine() {
  const line = document.querySelector("#watch .section-art polyline");
  if (!line) return;
  let entered = false;
  function finish() {
    line.classList.remove("drawing");
    observer.disconnect();
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (entered && !entry.isIntersecting) return finish();
    if (entered || !entry.isIntersecting) return;
    entered = true;
    if (reduce.matches) return finish();
    line.addEventListener("animationend", finish, { once: true });
    line.addEventListener("animationcancel", finish, { once: true });
    line.classList.add("drawing");
  });
  observer.observe(line);
}

export function initMotion() {
  // Content stays fully usable when enhancement APIs are unavailable.
  if (started || typeof IntersectionObserver === "undefined" || typeof Element === "undefined" || !Element.prototype.animate) return;
  started = true;
  initHeroMotion();
  reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  fine = window.matchMedia("(hover: hover) and (pointer: fine)");
  initGlass();
  revealObserver = new IntersectionObserver(reveal, { rootMargin: "0px 0px 32px 0px" });
  observeWatchLine();
  visibilityObserver = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) target.classList.toggle("is-offscreen", !isIntersecting);
  }, { rootMargin: "80px" });
  sceneElement = document.querySelector(".liquid-scene");
  if (sceneElement) {
    deskChapter = sceneElement.closest(".hero-bento");
    if (deskChapter && typeof ResizeObserver !== "undefined") {
      const geometry = new ResizeObserver(measureDesk);
      geometry.observe(deskChapter.firstElementChild);
      geometry.observe(document.querySelector(".nav"));
    }
    const layer = sceneElement.querySelector(".scene-parallax");
    sceneSpring = springFor(layer, 2, ([x,y]) => { layer.style.transform = `rotateX(${y}deg) rotateY(${x}deg)`; }, 14);
    visibilityObserver.observe(sceneElement);
    if (!reduce.matches) document.documentElement.classList.add("hero-enter");
    // Load choreography runs once; later content edits must not replay it.
    window.setTimeout(() => document.documentElement.classList.remove("hero-enter"), 1800);
  }
  const links = document.querySelector(".nav-links");
  if (links) {
    indicator = document.createElement("span");
    indicator.className = "nav-indicator";
    indicator.setAttribute("aria-hidden", "true");
    links.append(indicator);
  }
  const nav = document.querySelector(".nav");
  if (nav) {
    const bar = document.createElement("span");
    bar.className = "nav-progress";
    bar.setAttribute("aria-hidden", "true");
    progress = document.createElement("span");
    bar.append(progress);
    nav.append(bar);
  }
  board = document.getElementById("boardMarquee");
  if (board) {
    board.addEventListener("pointerleave", () => { boardPointer = null; leaveSurface(); });
    board.addEventListener("focusout", queueBoardPointer);
    new MutationObserver(queueBoardPointer).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  document.addEventListener("focusin", (event) => {
    for (const [node, animation] of revealAnimations) if (node.contains(event.target)) animation.cancel();
  });
  document.addEventListener("pointermove", movePointer, { passive: true });
  document.addEventListener("pointerleave", () => { clearPointer(); cancelPress(); });
  document.addEventListener("pointerdown", (event) => {
    if (reduce.matches || document.body.classList.contains("admin") || event.button !== 0) return;
    const button = event.target.closest?.(".btn, .scene-chip, .theme-btn, .marquee-toggle, .palette-entry, .dock-toggle, .avatar-frame, .nav-more summary");
    if (!button || button.disabled) return;
    releasePress();
    pressed = { element: button, pointerId: event.pointerId };
    animatePress(button, [{ scale: "1" }, { scale: ".965 .94" }], { duration: 140, easing: "ease-out", fill: "forwards" });
    const bounds = button.getBoundingClientRect();
    const ripple = document.createElement("span");
    ripple.className = "tap-ripple";
    ripple.setAttribute("aria-hidden", "true");
    ripple.style.left = `${event.clientX - bounds.left}px`;
    ripple.style.top = `${event.clientY - bounds.top}px`;
    button.append(ripple);
    const animation = ripple.animate([{ transform: "scale(.1)", opacity: .8 }, { transform: "scale(2.8)", opacity: 0 }], { duration: 650, easing: "cubic-bezier(.2,.7,.2,1)" });
    animation.finished.finally(() => ripple.remove()).catch(() => {});
  }, { passive: true });
  document.addEventListener("pointerup", (event) => { if (event.pointerId === pressed?.pointerId) releasePress(); }, { passive: true });
  document.addEventListener("pointercancel", cancelPress, { passive: true });
  window.addEventListener("blur", () => { boardPointer = null; clearPointer(); cancelPress(); });
  const rulers = document.querySelector(".desk-rulers");
  const coordinate = document.createTextNode("");
  rulers?.append(coordinate);
  const wide = window.matchMedia("(min-width: 1200px)");
  function paintScrollPosition() {
    const height = Math.max(0, document.documentElement.scrollHeight - document.documentElement.clientHeight);
    const y = Math.min(height, Math.max(0, window.scrollY));
    if (progress) progress.style.transform = `scaleX(${height ? y / height : 0})`;
    if (rulers && wide.matches) {
      const reading = `Y ${Math.round(y)} / ${height}`;
      if (coordinate.data !== reading) coordinate.data = reading;
    }
  }
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(paintScrollPosition).observe(document.body);
  wide.addEventListener("change", paintScrollPosition);
  window.addEventListener("pageshow", paintScrollPosition);
  window.addEventListener("resize", paintScrollPosition, { passive: true });
  paintScrollPosition();
  window.addEventListener("scroll", () => {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      clearPointer();
      queueBoardPointer();
      paintDesk();
      paintScrollPosition();
    });
  }, { passive: true });
  window.addEventListener("resize", () => { clearPointer(); measureDesk(); }, { passive: true });
  window.addEventListener("pageshow", measureDesk);
  document.addEventListener("visibilitychange", () => {
    document.body.classList.toggle("motion-hidden", document.hidden);
    if (document.hidden) {
      boardPointer = null;
      clearPointer();
      cancelPress();
      cancelAnimationFrame(frame);
      frame = 0;
    } else if (moving.size) wake(moving.values().next().value);
  });
  reduce.addEventListener("change", syncPreference);
  fine.addEventListener("change", clearPointer);
  refreshMotion();
  initBackground(backgroundProgress, deskPinned);
}
