import { esc, toast, api, formatDay, icon, appIcon, shotImg } from "./util.js?v=2026112805";
import { initMotion, refreshMotion } from "./motion.js?v=2026112805";
import { bindThemeSwitch } from "./theme.js?v=2026112805";
import { initAdmin } from "./admin.js?v=2026112805";
import { initDanmaku } from "./danmaku.js?v=2026112805";
import { initPalette } from "./palette.js?v=2026112805";
import { noteHref } from "../shared/notes.mjs?v=2026112805";
import { renderHeroTitle } from "./hero.js?v=2026112805";
import { initMarquee, refreshMarquee } from "./marquee.js?v=2026112805";
import { initAssistant } from "./assistant.js?v=2026112805";

const RESEARCH = "https://fresearch.cc.cd/";
const TELEGRAM_URL = "https://t.me/chaestgetrichbot";
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let marqueePlaying = true;
let siteView = "flow";
let siteCategory = "all";

const categoryTags = {
  market: new Set(["预测市场", "美股研究", "加密", "股票", "交易", "资讯", "模拟盘"]),
  learning: new Set(["学习", "课程导航", "扑克教学", "规则教学", "棋类教学"]),
  tools: new Set(["工具", "出行"]),
};

function categoryOf(item) {
  for (const [category, tags] of Object.entries(categoryTags)) {
    if (tags.has(item.tag)) return category;
  }
  return "other";
}

const state = {
  site: null,
  notes: { items: [] },
  watchlist: { sectors: [], disclaimer: "" },
  now: { text: "" },
  admin: false,
  health: null,
  hits: null,
};

export function getState() {
  return state;
}

export function setAdmin(on) {
  const next = Boolean(on);
  const changed = state.admin !== next;
  state.admin = next;
  document.body.classList.toggle("admin", state.admin);
  const button = document.getElementById("openAdminBtn");
  if (button) {
    button.classList.toggle("is-active", state.admin);
    button.querySelector("span").textContent = state.admin ? "编辑中" : "管理";
    button.setAttribute("aria-label", state.admin ? "当前已进入编辑模式" : "打开管理入口");
  }
  if (state.site && changed) render();
}

export function setContent({ site, notes, watchlist, now }) {
  if (site) state.site = site;
  if (notes) state.notes = notes;
  if (watchlist) state.watchlist = watchlist;
  if (now) state.now = now;
}

function liveProjects() {
  return (state.site.projects || []).filter((item) => item.status === "live" && item.live);
}

function visibleProjects() {
  return state.admin ? (state.site.projects || []) : liveProjects();
}

function setSectionVisible(id, on) {
  const section = document.getElementById(id)?.closest(".section");
  if (section) section.hidden = !on;
}

function listedSocials() {
  return (state.site.socials || []).flatMap((item) => {
    if (item.id === "telegram") {
      return [{
        ...item,
        href: item.href || TELEGRAM_URL,
        handle: item.handle || "@chaestgetrichbot",
        kind: "link",
        label: item.label || "Telegram",
        icon: item.icon || "telegram",
      }];
    }
    return item.kind !== "soon" && item.href ? [item] : [];
  });
}

function socialById(id) {
  return listedSocials().find((item) => item.id === id);
}

const visitFormat = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1 });
let statCells;
let statProgress = 0;
let finishStatCount;

function paintStats(progress) {
  statProgress = progress;
  for (const stat of statCells) {
    const value = Math.round(stat.value * progress);
    const text = stat.compact ? visitFormat.format(value) : String(value);
    if (stat.digit.textContent !== text) stat.digit.textContent = text;
  }
}

function observeStats(row) {
  let visible = false;
  let frame = 0;
  let start;
  const observer = new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    sync();
  });
  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    observer.disconnect();
    document.removeEventListener("visibilitychange", sync);
    reducedMotion.removeEventListener?.("change", sync);
    finishStatCount = null;
    paintStats(1);
  }
  function tick(time) {
    start ??= time;
    const t = (time - start) / 700;
    if (t >= 1) return finish();
    paintStats(1 - (1 - t) ** 3);
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    if (statProgress === 1) return;
    if (reducedMotion.matches || ((document.hidden || !visible) && frame)) return finish();
    if (visible && !document.hidden && !frame) frame = requestAnimationFrame(tick);
  }
  finishStatCount = finish;
  document.addEventListener("visibilitychange", sync);
  reducedMotion.addEventListener?.("change", sync);
  observer.observe(row);
}

function renderStats() {
  const row = document.getElementById("statRow");
  if (!statCells) {
    row.innerHTML = ["在线站点", "条观点", "只在盯", "次到访"].map((label) =>
      `<div class="stat"><b aria-hidden="true"></b><span class="sr-only"></span><span>${label}</span></div>`
    ).join("");
    statCells = Array.from(row.querySelectorAll(".stat"), (cell, index) => ({
      cell, digit: cell.querySelector("b"), exact: cell.querySelector(".sr-only"), compact: index === 3,
    }));
  }
  const values = [
    liveProjects().length,
    (state.notes.items || []).length,
    (state.watchlist.sectors || []).reduce((sum, sector) => sum + (sector.stocks || []).length, 0),
    Number(state.hits?.total || 0),
  ];
  statCells.forEach((stat, index) => {
    if (stat.value === values[index]) return;
    stat.value = values[index];
    stat.exact.textContent = String(stat.value);
    stat.cell.hidden = stat.compact && !stat.value;
  });
  if (state.admin || reducedMotion.matches || typeof IntersectionObserver === "undefined") {
    if (finishStatCount) return finishStatCount();
    return paintStats(1);
  }
  paintStats(statProgress);
  if (statProgress === 0 && !finishStatCount) observeStats(row);
}

function renderHero() {
  const profile = state.site.profile;
  document.getElementById("profileKicker").textContent = profile.kicker;
  document.getElementById("profileName").innerHTML = `${esc(profile.name)}<span class="name-dot" aria-hidden="true">.</span>`;
  renderHeroTitle(profile.title);
  document.getElementById("profileBio").textContent = profile.bio;
  const github = socialById("github");
  document.getElementById("heroActions").innerHTML = [
    `<a class="btn primary" href="#sites">探索作品 <span aria-hidden="true">↘</span></a>`,
    github?.href ? `<a class="hero-link" rel="me noopener" href="${esc(github.href)}" target="_blank">GitHub <span aria-hidden="true">↗</span></a>` : "",
    `<a class="hero-link" href="/about/">关于我 <span aria-hidden="true">↗</span></a>`,
  ].join("");
  const nowText = state.now?.text || "";
  const nowBox = document.getElementById("profileNow");
  if (nowBox) {
    nowBox.hidden = !nowText && !state.admin;
    const label = nowBox.querySelector(".now-text");
    if (label) label.textContent = nowText || "写一句最近在做的事";
  }
  renderStats();
}

function renderScene() {
  const scene = document.getElementById("sceneApps");
  if (!scene) return;
  const projects = liveProjects().slice(0, 5);
  scene.innerHTML = projects.map((item, i) => `
    <div class="scene-app scene-app-${i}"><div class="scene-float">
      <a class="scene-chip glass${i === 0 ? " scene-featured" : ""}" data-tint="${esc(item.tint || "blue")}" href="${esc(item.live)}" target="_blank" rel="noopener">
        ${i === 0 && item.shot ? `<div class="scene-preview">${shotImg(item.shot, "")}</div>` : ""}
        <span class="scene-app-copy">${appIcon(item.icon || "book", 48)}<span><small>${esc(item.tag)}</small><strong>${esc(item.name)}</strong></span><span class="scene-arrow" aria-hidden="true">↗</span></span>
      </a>
    </div></div>
  `).join("");
  scene.closest(".liquid-scene").hidden = !projects.length;
}

function siteCardHtml(item, clone) {
  // clone=true 的是跑马灯里用于无缝拼接的副本:对读屏隐藏、不进 Tab 序
  const tab = clone ? ' tabindex="-1"' : "";
  const hidden = clone ? ' aria-hidden="true"' : "";
  const repositoryOnly = !item.live && item.github && item.githubPublic !== false;
  const online = item.status === "live" && Boolean(item.live);
  const github = item.github && item.githubPublic !== false
    ? `<a class="btn${repositoryOnly ? " primary" : ""}" href="${esc(item.github)}" target="_blank" rel="noopener"${tab}>${appIcon("github", 18)} GitHub</a>`
    : "";
  return `
    <article class="card glass${repositoryOnly ? " repo-card" : ""}" data-id="${esc(item.id)}" data-tint="${esc(item.tint || "blue")}"${hidden}>
      ${item.shot && item.live ? `<a class="shot" href="${esc(item.live)}" target="_blank" rel="noopener"${tab}>${shotImg(item.shot, `${item.name} 页面截图`)}</a>` : ""}
      <div class="card-top">
        <span class="well app">${appIcon(item.icon || "book", 46)}</span>
        <span class="pill ${online ? "live" : item.status === "hidden" ? "degraded" : ""}"${online ? ` data-health="${esc(item.id)}"` : ""}>
          <i class="live-dot" aria-hidden="true"></i>
          <span class="pill-label">${item.status === "hidden" ? "已隐藏" : online ? "在线" : "公开源码"}</span>
        </span>
      </div>
      <div>
        <span class="pill">${esc(item.tag)}</span>
        <h3>${esc(item.name)}</h3>
      </div>
      <p>${esc(item.summary)}</p>
      ${item.updatedAt ? `<p class="project-updated">更新于 ${esc(formatDay(item.updatedAt))}</p>` : ""}
      <div class="card-links">
        ${item.live ? `<a class="btn primary" href="${esc(item.live)}" target="_blank" rel="noopener"${tab}>${icon("arrow")} 打开</a>` : ""}
        ${github}
      </div>
      <div class="row-actions project-actions">
        <button class="btn" type="button" data-edit-project="${esc(item.id)}"${tab}>${icon("edit")} 改项目</button>
        <button class="btn" type="button" data-move-project="${esc(item.id)}:-1" aria-label="向前移动"${tab}>↑</button>
        <button class="btn" type="button" data-move-project="${esc(item.id)}:1" aria-label="向后移动"${tab}>↓</button>
        <button class="btn danger" type="button" data-del-project="${esc(item.id)}"${tab}>${icon("trash")} 删除</button>
      </div>
    </article>`;
}

function directoryCard(item) {
  const github = item.github && item.githubPublic !== false;
  return `<article class="directory-card glass" data-id="${esc(item.id)}">
    <a class="directory-title" href="${esc(item.live)}" target="_blank" rel="noopener">
      ${appIcon(item.icon || "book", 40)}<div><small>${esc(item.tag)}</small><h3>${esc(item.name)}</h3></div><span class="directory-arrow" aria-hidden="true">↗</span>
    </a>
    <p>${esc(item.summary)}</p>
    <div class="directory-meta"><span class="pill live" data-health="${esc(item.id)}"><i class="live-dot" aria-hidden="true"></i><span class="pill-label">在线</span></span>
      ${item.updatedAt ? `<time>${esc(formatDay(item.updatedAt))}</time>` : ""}
      ${github ? `<a href="${esc(item.github)}" target="_blank" rel="noopener">GitHub ↗</a>` : ""}
    </div>
  </article>`;
}

function renderSites() {
  const items = visibleProjects();
  setSectionVisible("siteGrid", items.length > 0);
  const track = document.getElementById("siteGrid");
  if (!track) return;
  const flowAvailable = !state.admin && !reducedMotion.matches && items.length >= 4;
  const flowing = flowAvailable && siteView === "flow";
  const directory = !state.admin && !flowing;
  const views = document.getElementById("siteViews");
  views.hidden = !flowAvailable;
  for (const button of views.querySelectorAll("[data-view]")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === (flowing ? "flow" : "all")));
  }
  const filters = document.getElementById("siteFilters");
  filters.hidden = !directory;
  track.classList.toggle("site-directory", directory);
  if (directory) {
    const available = new Set(items.map(categoryOf));
    if (!available.has(siteCategory)) siteCategory = "all";
    for (const button of filters.querySelectorAll("[data-category]")) {
      const category = button.dataset.category;
      button.hidden = category !== "all" && !available.has(category);
      button.setAttribute("aria-pressed", String(category === siteCategory));
    }
    const results = siteCategory === "all" ? items : items.filter((item) => categoryOf(item) === siteCategory);
    document.getElementById("siteResultCount").textContent = `${results.length} 个站点`;
    track.innerHTML = results.map(directoryCard).join("");
  } else {
    const originals = items.map((item) => siteCardHtml(item, false)).join("");
    track.innerHTML = flowing ? originals + items.map((item) => siteCardHtml(item, true)).join("") : originals;
  }
  document.body.classList.toggle("marquee-on", flowing);
  syncMarqueeButton(flowing);
  if (flowing) {
    requestAnimationFrame(() => {
      const half = track.scrollWidth / 2;
      track.style.setProperty("--board-dur", `${Math.max(28, half / 48)}s`);
      refreshMarquee();
    });
  } else track.style.removeProperty("--board-dur");
  refreshMarquee();
}

function renderRepositories() {
  const publicProjects = (state.site.projects || []).filter((item) =>
    item.status === "live" && item.github && item.githubPublic !== false);
  const items = state.admin ? [] : publicProjects.filter((item) => !item.live);
  setSectionVisible("repoGrid", items.length > 0);
  const grid = document.getElementById("repoGrid");
  if (grid) grid.innerHTML = items.map((item) => `<li class="repo-row" data-id="${esc(item.id)}">
    <a href="${esc(item.github)}" target="_blank" rel="noopener">
      ${appIcon(item.icon || "github", 32)}
      <span class="repo-name"><strong>${esc(item.name)}</strong><small>${esc(item.tag)}</small></span>
      <span class="repo-summary">${esc(item.summary)}</span><span class="repo-destination">GitHub ↗</span>
    </a>
  </li>`).join("");
  const count = document.getElementById("repositoryCount");
  if (count) count.textContent = `${publicProjects.length} 个公开仓库 · ${publicProjects.filter((item) => item.live).length} 个已在上方站点展示`;
}

function syncMarqueeButton(canMarquee) {
  const toggle = document.getElementById("toggleMarqueeBtn");
  if (!toggle) return;
  toggle.hidden = !canMarquee;
  toggle.setAttribute("aria-pressed", String(canMarquee && marqueePlaying));
  toggle.innerHTML = `<span aria-hidden="true">${marqueePlaying ? "Ⅱ" : "▷"}</span><span>${marqueePlaying ? "暂停流动" : "继续流动"}</span>`;
  // Pause the existing CSS timeline; never replace cards or reset their position.
  document.body.classList.toggle("marquee-paused", !marqueePlaying);
}

function renderNotes() {
  const items = state.notes.items || [];
  document.getElementById("noteList").innerHTML = items.length ? items.map((item) => `
    <article class="note glass" data-id="${esc(item.id)}">
      <time>${icon("feather")} ${esc(formatDay(item.createdAt))}</time>
      <h3><a href="${esc(noteHref(item))}">${esc(item.title)}</a></h3>
      <p>${esc(item.body)}</p>
      <p class="note-more"><a href="${esc(noteHref(item))}">${item.slug ? "阅读全文" : "固定链接"}</a></p>
      <div class="note-actions">
        <button class="btn" type="button" data-edit-note="${esc(item.id)}">${icon("edit")} 改</button>
        <button class="btn danger" type="button" data-del-note="${esc(item.id)}">${icon("trash")} 删</button>
      </div>
    </article>
  `).join("") : `<div class="empty glass">${appIcon("notes", 48)}<span>最近没什么想写的。</span></div>`;
}

function renderWatch() {
  const sectors = state.watchlist.sectors || [];
  document.getElementById("watchDisclaimer").textContent = state.watchlist.disclaimer || "";
  document.getElementById("watchList").innerHTML = sectors.length ? sectors.map((sector) => `
    <article class="sector glass" data-id="${esc(sector.id)}" data-tint="amber">
      <div class="card-top">
        <span class="well app">${appIcon("watch", 48)}</span>
        <span class="pill">${esc((sector.stocks || []).length)} 只</span>
      </div>
      <h3>${esc(sector.name)}</h3>
      <p>${esc(sector.thesis)}</p>
      <div class="row-actions">
        <button class="btn" type="button" data-edit-sector="${esc(sector.id)}">${icon("edit")} 改板块</button>
        <button class="btn danger" type="button" data-del-sector="${esc(sector.id)}">${icon("trash")} 删板块</button>
      </div>
      <div class="stocks">
        ${(sector.stocks || []).map((stock) => `
          <div class="stock" data-id="${esc(stock.id)}">
            <div class="stock-head">
              <span class="symbol"><a href="${esc(RESEARCH)}" target="_blank" rel="noopener">${esc(stock.symbol)}</a></span>
              <strong>${esc(stock.name)}</strong>
              <div class="row-actions">
                <button class="btn" type="button" data-edit-stock="${esc(sector.id)}:${esc(stock.id)}">${icon("edit")}</button>
                <button class="btn danger" type="button" data-del-stock="${esc(sector.id)}:${esc(stock.id)}">${icon("trash")}</button>
              </div>
            </div>
            <p>${esc(stock.reason)}</p>
          </div>
        `).join("")}
      </div>
    </article>
  `).join("") : `<div class="empty glass">${appIcon("watch", 48)}<span>这阵子没盯什么票。</span></div>`;
}

function renderContact() {
  const items = listedSocials();
  if (!items.some((item) => item.id === "rss")) {
    items.push({ id: "rss", icon: "rss", label: "RSS 订阅", handle: "关注最新博文", href: "/rss/" });
  }
  document.getElementById("contactGrid").innerHTML = items.map((item) => `
    <a class="contact glass" href="${esc(item.href)}" ${item.href.startsWith("mailto:") ? "" : `target="_blank" rel="${item.id === "github" || item.id === "x" ? "me noopener" : "noopener"}"`}>
      <span class="well app">${appIcon(item.icon || "mail", 56)}</span>
      <small>${esc(item.label)}</small>
      <strong>${esc(item.handle || item.label)}</strong>
    </a>
  `).join("");
}

// 探活结果只改状态标签，不重渲染卡片，否则跑马灯动画会从头开始
function applyHealth() {
  for (const check of state.health?.checks || []) {
    const label = check.ok
      ? `在线${check.ms ? ` · ${check.ms}ms` : ""}`
      : check.status ? `异常 ${check.status}` : "连不上";
    const title = check.ok
      ? `最近一次探测 ${check.ms}ms（${formatDay(state.health.checkedAt)}）`
      : `最近一次探测没连上（${check.status ? `HTTP ${check.status}` : "超时"}）`;
    for (const pill of document.querySelectorAll(`[data-health="${CSS.escape(check.id)}"]`)) {
      pill.classList.toggle("live", check.ok);
      pill.classList.toggle("degraded", !check.ok);
      pill.title = title;
      const text = pill.querySelector(".pill-label");
      if (text) text.textContent = label;
    }
  }
}

export function render() {
  if (!state.site) return;
  renderHero();
  renderScene();
  renderSites();
  renderRepositories();
  renderNotes();
  renderWatch();
  renderContact();
  applyHealth();
  refreshMotion();
}

async function loadStaticSeed() {
  const [site, notes, watchlist, now] = await Promise.all([
    fetch("/data/site.json").then((res) => res.json()),
    fetch("/data/notes.json").then((res) => res.json()),
    fetch("/data/watchlist.json").then((res) => res.json()),
    fetch("/data/now.json").then((res) => res.json()).catch(() => ({ text: "" })),
  ]);
  return { site, notes, watchlist, now };
}

async function loadContent() {
  try {
    setContent(await api("/api/content"));
  } catch (error) {
    setContent(await loadStaticSeed());
    toast("内容接口暂不可用，已显示仓库里的种子稿。");
  }
}

// 一次会话只上报一笔，KV 的写配额扛得住
async function countVisit() {
  let counted = false;
  try {
    counted = sessionStorage.getItem("hubCounted") === "1";
  } catch (error) {}
  const hits = await api("/api/hit", { method: counted ? "GET" : "POST" });
  if (!counted) {
    try { sessionStorage.setItem("hubCounted", "1"); } catch (error) {}
  }
  state.hits = hits;
  renderStats();
}

async function loadHealth() {
  state.health = await api("/api/health");
  applyHealth();
}

async function initialize() {
  const entryHash = location.hash;
  bindThemeSwitch();
  await loadContent();
  render();
  initMotion();
  initMarquee();
  // The sticky desk and live carousel change section offsets after the static page is painted.
  if (entryHash && entryHash !== "#top" && window.performance?.getEntriesByType("navigation")[0]?.type !== "back_forward") {
    const target = document.getElementById(entryHash.slice(1));
    if (target?.matches("main section[id]")) requestAnimationFrame(() => {
      if (location.hash === entryHash) target.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }
  try {
    const session = await api("/api/session");
    setAdmin(Boolean(session.admin));
  } catch (error) {
    setAdmin(false);
  }
  initAdmin();
  initDanmaku();
  initPalette();
  initAssistant();
  function refreshSiteView() {
    renderSites();
    applyHealth();
    refreshMotion();
  }
  document.getElementById("siteViews").addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button || button.dataset.view === siteView) return;
    siteView = button.dataset.view;
    refreshSiteView();
  });
  document.getElementById("siteFilters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button || button.dataset.category === siteCategory) return;
    siteCategory = button.dataset.category;
    refreshSiteView();
  });
  document.getElementById("toggleMarqueeBtn")?.addEventListener("click", () => {
    marqueePlaying = !marqueePlaying;
    syncMarqueeButton(true);
  });
  reducedMotion.addEventListener?.("change", refreshSiteView);
  // 这两个都是装饰性的，失败就安静地保持静态兜底
  loadHealth().catch(() => {});
  countVisit().catch(() => {});
}

// 只有 main.js 发起启动。业务模块可以引用这里的状态，不会触发另一轮初始化。
let bootPromise;
export function boot() {
  if (!bootPromise) bootPromise = initialize();
  return bootPromise;
}
