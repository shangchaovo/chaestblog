import { THEMES } from "./util.js?v=2026112803";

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

function bindCurrentNav() {
  const header = document.querySelector(".nav");
  const links = Array.from(header?.querySelectorAll(".nav-links a[href]") || []);
  if (!links.length) return;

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
    const line = atEnd ? Infinity : header.getBoundingClientRect().bottom + 48;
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
