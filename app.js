// Browser-side uptime check. Cross-origin sites don't send CORS headers,
// so we use `no-cors`: the response is opaque, but a resolved fetch means
// the host answered (UP) and a rejected one means network/TLS/DNS failure (DOWN).
const HISTORY = 30;
const SLOW_MS = 1500;
const STORE_KEY = "eyesops:history";

const cfg = await fetch("services.json", { cache: "no-store" }).then((r) => r.json());
const history = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
const list = document.getElementById("list");
const tpl = document.getElementById("row");
const rows = new Map();

document.getElementById("title").textContent = cfg.title || "EyesOps";
document.title = cfg.title || "EyesOps";

for (const svc of cfg.services) {
  const li = tpl.content.firstElementChild.cloneNode(true);
  const a = li.querySelector(".name");
  a.textContent = svc.name;
  a.href = svc.url;
  li.querySelector(".group").textContent = svc.group || new URL(svc.url).host;
  list.append(li);
  rows.set(svc.url, li);
  render(svc, history[svc.url]?.at(-1));
}

async function probe(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const sep = url.includes("?") ? "&" : "?";
  const t0 = performance.now();
  try {
    await fetch(`${url}${sep}_eyesops=${Date.now()}`, { mode: "no-cors", cache: "no-store", signal: ctrl.signal });
    const ms = Math.round(performance.now() - t0);
    return { s: ms > SLOW_MS ? "slow" : "up", ms, t: Date.now() };
  } catch {
    return { s: "down", ms: null, t: Date.now() };
  } finally {
    clearTimeout(timer);
  }
}

function render(svc, last) {
  const li = rows.get(svc.url);
  li.classList.remove("up", "slow", "down");
  if (last) li.classList.add(last.s);
  li.querySelector(".ms").textContent = !last ? "…" : last.s === "down" ? "DOWN" : `${last.ms} ms`;
  const bars = li.querySelector(".bars");
  const h = history[svc.url] || [];
  bars.replaceChildren(
    ...Array.from({ length: HISTORY }, (_, i) => {
      const e = h[h.length - HISTORY + i];
      const b = document.createElement("i");
      if (e) { b.className = e.s; b.title = `${new Date(e.t).toLocaleTimeString()} · ${e.s === "down" ? "DOWN" : e.ms + " ms"}`; }
      return b;
    }),
  );
}

let running = false;
async function checkAll() {
  if (running) return;
  running = true;
  const results = await Promise.all(cfg.services.map(async (svc) => {
    const r = await probe(svc.url, cfg.timeoutMs || 8000);
    (history[svc.url] ||= []).push(r);
    history[svc.url] = history[svc.url].slice(-HISTORY);
    render(svc, r);
    return r;
  }));
  localStorage.setItem(STORE_KEY, JSON.stringify(history));
  const down = results.filter((r) => r.s === "down").length;
  const summary = document.getElementById("summary");
  summary.textContent = down ? `${down}개 서비스 응답 없음` : `모든 서비스 정상 (${results.length}개)`;
  summary.className = `summary ${down ? "bad" : "ok"}`;
  document.getElementById("updated").textContent = `마지막 확인 ${new Date().toLocaleTimeString()} · ${cfg.intervalSeconds || 60}초마다`;
  running = false;
}

document.getElementById("refresh").addEventListener("click", checkAll);
checkAll();
setInterval(checkAll, (cfg.intervalSeconds || 60) * 1000);
