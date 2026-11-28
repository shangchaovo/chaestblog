import { THEMES } from "./util.js?v=2026112804";

export function applyTheme(theme, persist) {
  const next = THEMES.includes(theme) ? theme : "liquid";
  document.documentElement.dataset.theme = next;
  if (persist) {
    try { localStorage.setItem("hubTheme", next); } catch (error) {}
  }
  for (const button of document.querySelectorAll(".theme-btn")) {
    button.setAttribute("aria-pressed", String(button.dataset.theme === next));
  }
}

function bindCompactNav(header) {
  const mobile = window.matchMedia("(max-width: 720px) and (prefers-reduced-motion: no-preference)");
  const menu = header.querySelector(".nav-more");
  let compact = false;
  let pivot = 0;

  function expand() {
    if (compact) {
      header.classList.remove("nav-compact");
      header.style.removeProperty("--nav-row-space");
      compact = false;
    }
    pivot = Math.max(0, window.scrollY);
  }

  function trackScroll() {
    const root = document.documentElement;
    // Ignore elastic overscroll at both ends when measuring a direction change.
    const y = Math.max(0, Math.min(window.scrollY, root.scrollHeight - root.clientHeight));
    if (y <= 72 || menu?.open || header.querySelector(":focus-visible")) {
      expand();
      pivot = y;
    } else if (compact) {
      pivot = Math.max(pivot, y);
      if (pivot - y >= 24) expand();
    } else {
      pivot = Math.min(pivot, y);
      if (y < 144 || y - pivot < 48) return;
      const fullHeight = header.offsetHeight;
      header.classList.add("nav-compact");
      // Move the missing row into the sticky header's top margin to keep anchors in place.
      header.style.setProperty("--nav-row-space", `${fullHeight - header.offsetHeight}px`);
      compact = true;
      pivot = y;
    }
  }

  function configure() {
    expand();
    if (mobile.matches) window.addEventListener("scroll", trackScroll, { passive: true });
    else window.removeEventListener("scroll", trackScroll);
  }
  header.addEventListener("focusin", (event) => {
    if (event.target.matches(":focus-visible")) expand();
  });
  menu?.addEventListener("toggle", () => { if (menu.open) expand(); });
  window.addEventListener("pageshow", expand);
  mobile.addEventListener("change", configure);
  configure();
}

function bindCurrentNav() {
  const header = document.querySelector(".nav");
  const links = Array.from(header?.querySelectorAll(".nav-links a[href]") || []);
  if (!links.length) return;
  bindCompactNav(header);

  if (!document.getElementById("top")) {
    if (document.body.classList.contains("notfound-page")) return;
    const path = location.pathname.replace(/\/index\.html$/, "/").replace(/\/?$/, "/");
    const link = links.find((item) => !item.hash && path.startsWith(item.pathname));
    if (link) link.setAttribute("aria-current", path === link.pathname ? "page" : "location");
    return;
  }

  const bySection = new Map(links.map((link) => [link.hash.slice(1) || link.pathname.split("/")[1], link]));
  bySection.set("top", header.querySelector(".brand"));
  bySection.set("opensource", bySection.get("sites"));
  const sections = Array.from(document.querySelectorAll("main section[id]"))
    .filter((section) => bySection.get(section.id));
  let current;
  let frame = 0;

  function update() {
    frame = 0;
    const atEnd = window.scrollY > 0 && Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight;
    const reservedRow = parseFloat(header.style.getPropertyValue("--nav-row-space")) || 0;
    const line = atEnd ? Infinity : header.getBoundingClientRect().bottom + reservedRow + 48;
    let selected = bySection.get("top");
    for (const section of sections) {
      const rect = section.getBoundingClientRect();
      if (!rect.height || rect.top > line) continue;
      selected = bySection.get(section.id);
      // Notes and watch share a row on wide screens. Honor a visible fragment in that row.
      if (section.id === location.hash.slice(1) && rect.bottom > line) break;
    }
    if (current === selected) return;
    current?.removeAttribute("aria-current");
    selected?.setAttribute("aria-current", "location");
    current = selected;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("hashchange", schedule);
  window.addEventListener("pageshow", schedule);
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(schedule);
    observer.observe(header);
    for (const section of sections) observer.observe(section);
  }
  update();
}

let themeAnimation;

export function bindThemeSwitch() {
  bindCurrentNav();
  applyTheme(document.documentElement.dataset.theme || "liquid", false);
  document.querySelector(".theme-switch")?.addEventListener("click", (event) => {
    const button = event.target.closest(".theme-btn");
    if (!button) return;
    const theme = button.dataset.theme;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const content = document.querySelector("main");
    const opacity = themeAnimation && content ? Number(getComputedStyle(content).opacity) : .78;
    themeAnimation?.cancel();
    applyTheme(theme, true);
    // Animate the live content: snapshots freeze hit testing during a theme switch.
    if (!reduce && content?.animate) {
      themeAnimation = content.animate([{ opacity }, { opacity: 1 }], {
        duration: 420, easing: "cubic-bezier(.2,.7,.2,1)",
      });
      const animation = themeAnimation;
      animation.finished.then(() => {
        if (themeAnimation === animation) themeAnimation = null;
      }).catch(() => {});
    }
  });
  const menu = document.querySelector(".nav-more");
  if (!menu) return;
  document.addEventListener("click", (event) => {
    if (!menu.contains(event.target) || event.target.closest(".theme-btn, .admin-entry")) {
      menu.open = false;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
}
