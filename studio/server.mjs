import { createServer } from "node:http";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rename, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { basename, extname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const PORT = Number(process.env.STUDIO_PORT || 4173);
const HOST = process.env.STUDIO_HOST || "0.0.0.0";
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || "http://n8n:5678/webhook/studio-command";
const OLLAMA_URL = (process.env.OLLAMA_URL || "http://ollama:11434").replace(/\/$/, "");
const VISION_MODEL = process.env.OLLAMA_VISION_MODEL || "qwen2.5vl:3b";
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const ROOT = fileURLToPath(new URL(".", import.meta.url));
const INDEX_FILE = join(ROOT, "index.html");
const MEDIA_DIR = resolve(process.env.MEDIA_INBOX_DIR || join(ROOT, "..", "media-inbox"));
const OUTPUT_DIR = resolve(process.env.STUDIO_OUTPUT_DIR || join(ROOT, "..", "studio-output"));
const STATE_FILE = join(OUTPUT_DIR, ".studio-state.json");
const BODY_LIMIT = 2 * 1024 * 1024;
const UPLOAD_LIMIT = 250 * 1024 * 1024;
const VALID_STATUSES = new Set(["idle", "queued", "working", "review", "needs-approval", "error"]);
const IMAGE_TYPES = new Map([[".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".png", "image/png"], [".webp", "image/webp"], [".gif", "image/gif"]]);
const VIDEO_TYPES = new Map([[".mp4", "video/mp4"], [".mov", "video/quicktime"], [".m4v", "video/x-m4v"], [".webm", "video/webm"], [".mkv", "video/x-matroska"]]);
const ALLOWED_TYPES = new Set([...IMAGE_TYPES.keys(), ...VIDEO_TYPES.keys()]);

const team = [
  { id: "leader", name: "Leader", role: "接收命令 · 拆解與分派" },
  { id: "video-editor", name: "剪片專員", role: "短片剪輯 · 字幕草稿" },
  { id: "shop-marketer", name: "3D 小舖行銷", role: "商品角度 · 宣傳視覺" },
  { id: "copywriter", name: "社群文案", role: "貼文 · 短影音文案" },
  { id: "publisher", name: "發布專員", role: "平台格式 · 發布準備" },
  { id: "qa-reviewer", name: "內容檢查", role: "商品事實 · 品牌檢查" },
  { id: "performance-analyst", name: "成效分析", role: "等待平台成效資料" }
];

function freshAgents() {
  return team.map((agent) => ({
    ...agent,
    status: "idle",
    task: agent.id === "leader" ? "等候你的命令" : agent.id === "performance-analyst" ? "等待貼文成效資料" : "等待 Leader 分派"
  }));
}

function initialState() {
  return {
    commandId: null,
    command: "",
    message: "工作室就緒，等候 Leader 接收命令。",
    updatedAt: new Date().toISOString(),
    agents: freshAgents(),
    deliverables: [],
    events: [],
    conversations: Object.fromEntries(team.map((agent) => [agent.id, []])),
    selectedMedia: [],
    mediaAnalysis: "",
    assets: []
  };
}

let state = initialState();
let artifactJobId = null;
let persistQueue = Promise.resolve();

await mkdir(MEDIA_DIR, { recursive: true });
await mkdir(OUTPUT_DIR, { recursive: true });
try {
  const saved = JSON.parse(await readFile(STATE_FILE, "utf8"));
  if (saved && Array.isArray(saved.agents) && typeof saved.message === "string") {
    state = { ...initialState(), ...saved };
    state.agents = freshAgents().map((agent) => ({ ...agent, ...(saved.agents.find((item) => item.id === agent.id) || {}) }));
  }
} catch {
  // A first launch has no saved board yet.
}

function persistState() {
  const snapshot = JSON.stringify(state, null, 2);
  persistQueue = persistQueue.then(async () => {
    const temporary = STATE_FILE + ".tmp";
    await import("node:fs/promises").then(({ writeFile }) => writeFile(temporary, snapshot, "utf8"));
    await rename(temporary, STATE_FILE);
  }).catch((error) => console.error("Unable to save studio state:", error.message));
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

function touch(message) {
  state.message = message;
  state.updatedAt = new Date().toISOString();
  persistState();
}

function addEvent(message) {
  state.events.unshift({ message, at: new Date().toISOString() });
  state.events = state.events.slice(0, 30);
}

function addMessage(agentId, role, text, key = randomUUID(), extra = {}) {
  const conversation = state.conversations[agentId] || (state.conversations[agentId] = []);
  if (conversation.some((item) => item.key === key)) return;
  conversation.push({ key, role, text: String(text).slice(0, 8000), at: new Date().toISOString(), ...extra });
  state.conversations[agentId] = conversation.slice(-50);
  persistState();
}

function updateAgent(update) {
  if (!update || typeof update.agentId !== "string" || !VALID_STATUSES.has(update.status)) return;
  const agent = state.agents.find((item) => item.id === update.agentId);
  if (!agent) return;
  agent.status = update.status;
  if (typeof update.task === "string") agent.task = update.task.slice(0, 240);
  persistState();
}

function cleanFilename(value) {
  const leaf = basename(String(value || "").replaceAll("\\", "/")).normalize("NFC");
  const cleaned = leaf.replace(/[\u0000-\u001f\u007f/\\<>:"|?*]/g, "_").trim().slice(0, 150);
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "";
}

function isInside(folder, path) {
  const base = resolve(folder) + (process.platform === "win32" ? "\\" : "/");
  return resolve(path).startsWith(base);
}

async function mediaEntries() {
  const files = await readdir(MEDIA_DIR, { withFileTypes: true });
  const entries = [];
  for (const entry of files) {
    if (!entry.isFile()) continue;
    const filename = cleanFilename(entry.name);
    const extension = extname(filename).toLowerCase();
    if (!ALLOWED_TYPES.has(extension)) continue;
    const path = join(MEDIA_DIR, filename);
    const info = await stat(path);
    entries.push({
      id: filename,
      name: filename,
      type: IMAGE_TYPES.get(extension) || VIDEO_TYPES.get(extension),
      kind: IMAGE_TYPES.has(extension) ? "image" : "video",
      size: info.size,
      updatedAt: info.mtime.toISOString(),
      url: "/api/media/file?name=" + encodeURIComponent(filename)
    });
  }
  return entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function outputEntries() {
  const files = await readdir(OUTPUT_DIR, { withFileTypes: true });
  const entries = [];
  for (const entry of files) {
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    const filename = cleanFilename(entry.name);
    const info = await stat(join(OUTPUT_DIR, filename));
    const extension = extname(filename).toLowerCase();
    entries.push({
      name: filename,
      size: info.size,
      updatedAt: info.mtime.toISOString(),
      kind: extension === ".mp4" ? "video" : extension === ".svg" || extension === ".png" ? "image" : "file",
      url: "/api/outputs/file?name=" + encodeURIComponent(filename)
    });
  }
  return entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function sendLocalFile(response, folder, filename, download = false) {
  const safe = cleanFilename(filename);
  if (!safe) return sendJson(response, 400, { error: "檔案名稱無效。" });
  const path = resolve(folder, safe);
  if (!isInside(folder, path)) return sendJson(response, 403, { error: "無法讀取這個檔案。" });
  let info;
  try {
    info = await stat(path);
  } catch {
    return sendJson(response, 404, { error: "找不到這個檔案。" });
  }
  if (!info.isFile()) return sendJson(response, 404, { error: "找不到這個檔案。" });
  const extension = extname(safe).toLowerCase();
  const contentType = IMAGE_TYPES.get(extension) || VIDEO_TYPES.get(extension) || (extension === ".svg" ? "image/svg+xml" : "application/octet-stream");
  response.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": info.size,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(safe)}`
  });
  createReadStream(path).pipe(response);
}

function runProcess(binary, args, { maxOutput = 24 * 1024 * 1024 } = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(binary, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const stdout = [];
    const stderr = [];
    let stdoutSize = 0;
    child.stdout.on("data", (chunk) => {
      stdoutSize += chunk.length;
      if (stdoutSize <= maxOutput) stdout.push(chunk);
    });
    child.stderr.on("data", (chunk) => { if (stderr.reduce((size, part) => size + part.length, 0) < 512 * 1024) stderr.push(chunk); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise({ stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr).toString("utf8") });
      else reject(new Error((Buffer.concat(stderr).toString("utf8").trim() || `${binary} exited with code ${code}`).slice(-3000)));
    });
  });
}

async function imageForAnalysis(item) {
  const path = join(MEDIA_DIR, item.name);
  const seek = item.kind === "video" ? ["-ss", "1"] : [];
  const { stdout } = await runProcess(FFMPEG, ["-hide_banner", "-loglevel", "error", ...seek, "-i", path, "-frames:v", "1", "-vf", "scale=900:1200:force_original_aspect_ratio=decrease", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "5", "pipe:1"], { maxOutput: 5 * 1024 * 1024 });
  return stdout;
}

async function analyzeMedia(items) {
  const notes = [];
  let modelUsed = false;
  for (const item of items.slice(0, 4)) {
    const detail = `${item.name}（${item.kind === "image" ? "圖片" : "影片"}，${Math.max(1, Math.round(item.size / 1024))} KB）`;
    try {
      const image = await imageForAnalysis(item);
      const response = await fetch(OLLAMA_URL + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(180000),
        body: JSON.stringify({
          model: VISION_MODEL,
          stream: false,
          keep_alive: "0",
          messages: [{ role: "user", content: "請用繁體中文簡短描述這個商品素材中看得見的內容、顏色、角度和背景。只描述畫面確定的事實，不猜規格、材質、價格或功效。限 90 字。", images: [image.toString("base64")] }],
          options: { temperature: 0.2 }
        })
      });
      if (!response.ok) throw new Error("vision model unavailable");
      const result = await response.json();
      const description = result.message?.content?.trim();
      if (!description) throw new Error("empty vision response");
      notes.push(`${detail}：${description}`);
      modelUsed = true;
    } catch (error) {
      notes.push(`${detail}：已加入工作包；本機視覺模型目前無法分析此檔案。`);
    }
  }
  if (items.length > 4) notes.push(`另有 ${items.length - 4} 個檔案供剪輯使用（超過 4 個的素材不送模型分析）。`);
  return { notes: notes.join("\n"), modelUsed };
}

function escapeXml(text) {
  return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function getMarketingText() {
  const item = state.deliverables.find((deliverable) => /文案|copy|社群|行銷|marketing/i.test(String(deliverable.role || deliverable.agentId || "")));
  const raw = typeof item?.output === "string" ? item.output : JSON.stringify(item?.output || "");
  const firstLine = raw.split(/\r?\n/).map((line) => line.replace(/^[-*#\d.\s]+/, "").trim()).find((line) => line.length > 4 && !line.startsWith("{"));
  return (firstLine || state.command.split(/[。.!?\n]/)[0] || "為日常添一點創意").slice(0, 72);
}

async function posterSource(items) {
  const source = items.find((item) => item.kind === "image") || items.find((item) => item.kind === "video");
  if (!source) return null;
  const bytes = await imageForAnalysis(source);
  return { bytes, mime: "image/jpeg" };
}

async function createPromoImage(items, stamp) {
  const source = await posterSource(items);
  if (!source) return null;
  const title = escapeXml(getMarketingText());
  const encoded = source.bytes.toString("base64");
  const lines = title.match(/.{1,22}/gu) || [title];
  const titleSpans = lines.slice(0, 3).map((line, index) => `<tspan x="72" dy="${index === 0 ? 0 : 65}">${escapeXml(line)}</tspan>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101713" stop-opacity=".04"/><stop offset=".45" stop-color="#101713" stop-opacity=".1"/><stop offset="1" stop-color="#101713" stop-opacity=".9"/></linearGradient><clipPath id="frame"><rect width="1080" height="1350" rx="0"/></clipPath></defs><g clip-path="url(#frame)"><image href="data:${source.mime};base64,${encoded}" width="1080" height="1350" preserveAspectRatio="xMidYMid slice"/><rect width="1080" height="1350" fill="url(#shade)"/><rect x="56" y="55" width="240" height="52" rx="26" fill="#fff" fill-opacity=".9"/><text x="82" y="90" font-family="sans-serif" font-size="24" font-weight="700" fill="#23392d">3D 小舖</text><text x="72" y="930" font-family="sans-serif" font-size="49" font-weight="700" fill="#fff">${titleSpans}</text><text x="74" y="1176" font-family="sans-serif" font-size="27" fill="#f2f5ef">為日常添一點創意</text><path d="M74 1220h128" stroke="#c5e2c8" stroke-width="5" stroke-linecap="round"/><text x="74" y="1294" font-family="sans-serif" font-size="21" letter-spacing="3" fill="#fff" fill-opacity=".84">MADE FOR YOUR SPACE</text></g></svg>`;
  const svgName = `宣傳圖-${stamp}.svg`;
  const pngName = `宣傳圖-${stamp}.png`;
  await import("node:fs/promises").then(({ writeFile }) => writeFile(join(OUTPUT_DIR, svgName), svg, "utf8"));
  await runProcess("rsvg-convert", ["-w", "1080", "-h", "1350", "-o", join(OUTPUT_DIR, pngName), join(OUTPUT_DIR, svgName)]);
  return [
    { name: pngName, kind: "image", label: "宣傳圖片 PNG（可上傳社群）", url: "/api/outputs/file?name=" + encodeURIComponent(pngName), downloadUrl: "/api/outputs/file?name=" + encodeURIComponent(pngName) + "&download=1" },
    { name: svgName, kind: "file", label: "宣傳圖片 SVG（可編輯原稿）", url: "/api/outputs/file?name=" + encodeURIComponent(svgName) + "&download=1", downloadUrl: "/api/outputs/file?name=" + encodeURIComponent(svgName) + "&download=1" }
  ];
}

function srtTime(seconds) {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const millis = Math.floor((seconds - whole) * 1000);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(millis).padStart(3, "0")}`;
}

async function createVideo(items, stamp) {
  const selected = items.slice(0, 7);
  const workDir = join(OUTPUT_DIR, `.edit-${stamp}`);
  await mkdir(workDir, { recursive: true });
  const segmentPaths = [];
  let timeCursor = 0;
  const captions = [];
  for (let index = 0; index < selected.length; index += 1) {
    const item = selected[index];
    const source = join(MEDIA_DIR, item.name);
    const segment = join(workDir, `part-${String(index + 1).padStart(2, "2")}.mp4`);
    const duration = item.kind === "image" ? 3.5 : 5;
    const filters = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p";
    const input = item.kind === "image"
      ? ["-loop", "1", "-framerate", "30", "-t", String(duration), "-i", source]
      : ["-i", source, "-t", String(duration)];
    await runProcess(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...input, "-an", "-vf", filters, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-r", "30", "-movflags", "+faststart", segment]);
    segmentPaths.push(segment);
    captions.push(`${index + 1}\n${srtTime(timeCursor)} --> ${srtTime(timeCursor + duration)}\n${index === 0 ? getMarketingText() : "看看這件作品，為你的空間加一點個性。"}\n`);
    timeCursor += duration;
  }
  const concatFile = join(workDir, "concat.txt");
  await import("node:fs/promises").then(({ writeFile }) => writeFile(concatFile, segmentPaths.map((path) => `file '${path.replaceAll("'", "'\\''")}'`).join("\n"), "utf8"));
  const videoName = `短片草稿-${stamp}.mp4`;
  await runProcess(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", "-movflags", "+faststart", join(OUTPUT_DIR, videoName)]);
  const captionsName = `字幕草稿-${stamp}.srt`;
  await import("node:fs/promises").then(({ writeFile }) => writeFile(join(OUTPUT_DIR, captionsName), captions.join("\n"), "utf8"));
  return [
    { name: videoName, kind: "video", label: "直式短片 MP4（靜音剪輯草稿）", url: "/api/outputs/file?name=" + encodeURIComponent(videoName), downloadUrl: "/api/outputs/file?name=" + encodeURIComponent(videoName) + "&download=1" },
    { name: captionsName, kind: "file", label: "字幕文案 SRT", url: "/api/outputs/file?name=" + encodeURIComponent(captionsName) + "&download=1", downloadUrl: "/api/outputs/file?name=" + encodeURIComponent(captionsName) + "&download=1" }
  ];
}

async function generateArtifacts(items, commandId) {
  if (!items.length || artifactJobId === commandId) return;
  artifactJobId = commandId;
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const assets = [];
  updateAgent({ agentId: "video-editor", status: "working", task: "把你選取的素材剪成直式短片" });
  updateAgent({ agentId: "shop-marketer", status: "working", task: "用商品素材排版宣傳圖片" });
  touch("素材已送交剪片與行銷專員，正在製作可下載的宣傳草稿。");
  try {
    assets.push(...await createPromoImage(items, stamp));
  } catch (error) {
    addEvent("宣傳圖片未能產生：" + error.message.slice(0, 180));
  }
  try {
    assets.push(...await createVideo(items, stamp));
  } catch (error) {
    addEvent("短片未能產生：" + error.message.slice(0, 180));
  }
  if (state.commandId !== commandId) return;
  state.assets = assets;
  const videoReady = assets.some((asset) => asset.kind === "video");
  const imageReady = assets.some((asset) => asset.kind === "image");
  updateAgent({ agentId: "video-editor", status: videoReady ? "review" : "error", task: videoReady ? "短片草稿已完成，等待你查看" : "短片未能完成；請確認素材格式與 FFmpeg 服務" });
  updateAgent({ agentId: "shop-marketer", status: imageReady ? "review" : "error", task: imageReady ? "宣傳圖片已完成，等待你查看" : "宣傳圖片未能完成；請加入圖片或影片素材" });
  const descriptions = assets.map((asset) => `${asset.label}：${asset.name}`).join("\n");
  state.deliverables = [
    ...state.deliverables.filter((item) => item.type !== "artifact"),
    ...assets.map((asset) => ({ agentId: asset.kind === "video" || asset.kind === "file" ? "video-editor" : "shop-marketer", role: asset.label, task: "由你選取的素材產生，可下載後再編輯。", output: asset.name, type: "artifact", url: asset.url, downloadUrl: asset.downloadUrl }))
  ];
  addMessage("video-editor", "agent", descriptions || "目前沒有可用的輸出；請確認已選取圖片或影片。", commandId + ":assets");
  addMessage("shop-marketer", "agent", imageReady ? "宣傳圖已用你選取的商品素材排版。請檢查商品外觀與文案後再發布。" : "請在素材收件匣加入至少一張圖片或一段影片，再交給我做宣傳圖。", commandId + ":promo-note");
  touch(assets.length ? "素材剪輯與宣傳排版已完成，請查看工作包。" : "素材處理沒有產生檔案，請查看專員訊息並確認素材格式。");
  addEvent(assets.length ? "素材剪輯與宣傳圖片草稿已完成" : "素材處理沒有產生可用檔案");
  persistState();
}

function inferAgent(deliverable) {
  const label = String(deliverable.agentId || deliverable.role || "").toLowerCase();
  if (/video|剪片|剪輯/.test(label)) return "video-editor";
  if (/market|行銷|商品/.test(label)) return "shop-marketer";
  if (/copy|文案|社群/.test(label)) return "copywriter";
  if (/publish|發布/.test(label)) return "publisher";
  if (/qa|檢查/.test(label)) return "qa-reviewer";
  return "leader";
}

async function handle(request, response) {
  const url = new URL(request.url || "/", "http://localhost");

  if (request.method === "GET" && url.pathname === "/api/health") {
    return sendJson(response, 200, { ok: true, service: "3d-shop-studio", mediaInbox: MEDIA_DIR, outputFolder: OUTPUT_DIR });
  }
  if (request.method === "GET" && url.pathname === "/api/state") return sendJson(response, 200, state);
  if (request.method === "GET" && url.pathname === "/api/media") return sendJson(response, 200, { items: await mediaEntries(), folder: MEDIA_DIR });
  if (request.method === "GET" && url.pathname === "/api/outputs") return sendJson(response, 200, { items: await outputEntries(), folder: OUTPUT_DIR });
  if (request.method === "GET" && url.pathname === "/api/media/file") return sendLocalFile(response, MEDIA_DIR, url.searchParams.get("name"), url.searchParams.get("download") === "1");
  if (request.method === "GET" && url.pathname === "/api/outputs/file") return sendLocalFile(response, OUTPUT_DIR, url.searchParams.get("name"), url.searchParams.get("download") === "1");

  if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    const html = await readFile(INDEX_FILE);
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    return response.end(html);
  }

  if (request.method === "PUT" && url.pathname === "/api/media/upload") {
    const filename = cleanFilename(url.searchParams.get("name"));
    const extension = extname(filename).toLowerCase();
    if (!filename || !ALLOWED_TYPES.has(extension)) return sendJson(response, 415, { error: "請選擇 JPG、PNG、WebP、GIF、MP4、MOV、M4V、WebM 或 MKV 素材。" });
    const target = resolve(MEDIA_DIR, filename);
    if (!isInside(MEDIA_DIR, target)) return sendJson(response, 400, { error: "檔案名稱無效。" });
    let size = 0;
    const limiter = new Transform({ transform(chunk, encoding, callback) { size += chunk.length; callback(size > UPLOAD_LIMIT ? new Error("單一檔案不可大於 250 MB。") : null, chunk); } });
    try {
      await pipeline(request, limiter, createWriteStream(target, { flags: "wx" }));
      addEvent("已加入素材：" + filename);
      touch("素材已放入專用收件匣。");
      return sendJson(response, 201, { ok: true, name: filename, size });
    } catch (error) {
      if (error.code === "EEXIST") return sendJson(response, 409, { error: "這個檔名已存在，請重新命名後再加。" });
      try { await import("node:fs/promises").then(({ unlink }) => unlink(target)); } catch {}
      return sendJson(response, error.message.includes("250 MB") ? 413 : 400, { error: error.message });
    }
  }

  if (request.method === "POST" && url.pathname === "/api/commands") {
    const body = await readJson(request);
    const command = typeof body.command === "string" ? body.command.trim() : "";
    if (!command) return sendJson(response, 400, { error: "請先輸入要交給 Leader 的命令。" });
    if (command.length > 6000) return sendJson(response, 413, { error: "命令太長，請控制在 6000 字元內。" });
    const entries = await mediaEntries();
    const requested = Array.isArray(body.mediaIds) ? body.mediaIds.map(cleanFilename) : [];
    const selected = entries.filter((item) => requested.includes(item.name)).slice(0, 7);
    const commandId = randomUUID();
    state.commandId = commandId;
    state.command = command;
    state.deliverables = [];
    state.assets = [];
    state.selectedMedia = selected.map(({ name, kind, size }) => ({ name, kind, size }));
    state.mediaAnalysis = "";
    state.agents = freshAgents().map((agent) => ({ ...agent, status: agent.id === "leader" ? "working" : agent.id === "performance-analyst" ? "idle" : "queued", task: agent.id === "leader" ? "接收命令並拆解工作" : agent.id === "performance-analyst" ? "等待貼文成效資料" : "等待 Leader 分派" }));
    state.conversations = Object.fromEntries(team.map((agent) => [agent.id, []]));
    addMessage("leader", "user", command, commandId + ":user");
    touch("命令已送交 Leader，正在啟動工作流程。");
    addEvent("Leader 收到新命令");

    let enrichedCommand = command;
    if (selected.length) {
      updateAgent({ agentId: "video-editor", status: "working", task: "正在檢視你選取的圖片與影片素材" });
      updateAgent({ agentId: "shop-marketer", status: "working", task: "正在檢視商品素材" });
      const analysis = await analyzeMedia(selected);
      state.mediaAnalysis = analysis.notes;
      enrichedCommand = `${command.slice(0, 5000)}\n\n【使用者選取的本機素材】\n${analysis.notes.slice(0, 850)}\n視覺描述只代表素材中可見的內容；不得把未提供的價格、尺寸、材質或商品功效寫成事實。`;
      addMessage("leader", "agent", analysis.modelUsed ? "我已經檢視你選取的素材，會把可見內容交給各專員參考。" : "我已經收到你選取的素材。視覺模型目前未連線，團隊會依檔名與你提供的商品資料處理。", commandId + ":media-note");
      touch("素材已整理好，Leader 正在分派工作。");
    }

    try {
      const result = await fetch(N8N_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(240000), body: JSON.stringify({ commandId, command: enrichedCommand, media: state.selectedMedia, mediaContext: state.mediaAnalysis }) });
      if (!result.ok) {
        updateAgent({ agentId: "leader", status: "error", task: "無法啟動 n8n；請確認流程已發佈。" });
        touch("n8n 沒有接受命令。請確認 creative-studio-command 流程已發佈。");
        return sendJson(response, 502, { error: state.message, state });
      }
      touch("Leader 已收到命令，正在分派工作。");
      if (selected.length) void generateArtifacts(selected, commandId);
      return sendJson(response, 202, { accepted: true, commandId, state });
    } catch (error) {
      updateAgent({ agentId: "leader", status: "error", task: "無法連線到 n8n。" });
      touch("連不到 n8n。請先啟動服務並發佈工作流程。");
      return sendJson(response, 502, { error: state.message + (error?.name === "TimeoutError" ? "（等待逾時）" : ""), state });
    }
  }

  if (request.method === "POST" && url.pathname === "/api/events") {
    const body = await readJson(request);
    if (body.commandId && state.commandId && body.commandId !== state.commandId) return sendJson(response, 409, { error: "這是較舊命令的事件，已忽略。" });
    if (Array.isArray(body.agents)) body.agents.forEach(updateAgent);
    if (body.agentId) updateAgent(body);
    if (Array.isArray(body.deliverables)) {
      state.deliverables = body.deliverables.slice(0, 12);
      for (const deliverable of state.deliverables) {
        const agentId = inferAgent(deliverable);
        const output = typeof deliverable.output === "string" ? deliverable.output : JSON.stringify(deliverable.output || {}, null, 2);
        const key = `${state.commandId}:${agentId}:${String(output).slice(0, 220)}`;
        addMessage(agentId, "agent", output, key, { title: deliverable.role || deliverable.task || "工作草稿" });
      }
    }
    if (typeof body.command === "string") state.command = body.command.slice(0, 6000);
    if (typeof body.message === "string") {
      touch(body.message.slice(0, 500));
      addEvent(body.message.slice(0, 500));
      addMessage("leader", "agent", body.message.slice(0, 1000), `${state.commandId}:status:${body.message.slice(0, 120)}`);
    } else {
      state.updatedAt = new Date().toISOString();
      persistState();
    }
    return sendJson(response, 200, { ok: true, updatedAt: state.updatedAt });
  }

  return sendJson(response, 404, { error: "Not found" });
}

const server = createServer((request, response) => {
  handle(request, response).catch((error) => {
    if (!response.headersSent) sendJson(response, error.statusCode || 500, { error: error.message || "Internal server error." });
    else response.end();
  });
});

server.listen(PORT, HOST, () => console.log(`3D Shop Studio listening on ${HOST}:${PORT}; media inbox: ${MEDIA_DIR}; output: ${OUTPUT_DIR}`));

