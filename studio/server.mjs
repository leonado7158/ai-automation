import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.STUDIO_PORT || 4173);
const HOST = process.env.STUDIO_HOST || "0.0.0.0";
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || "http://n8n:5678/webhook/studio-command";
const INDEX_FILE = join(fileURLToPath(new URL(".", import.meta.url)), "index.html");
const BODY_LIMIT = 48 * 1024;
const VALID_STATUSES = new Set(["idle", "queued", "working", "review", "needs-approval", "error"]);

const team = [
  { id: "leader", name: "Leader", role: "接收命令 · 拆解與分派" },
  { id: "video-editor", name: "剪片專員", role: "分鏡 · 節奏 · 字幕方案" },
  { id: "shop-marketer", name: "3D 小舖行銷", role: "定位 · 活動 · 受眾" },
  { id: "copywriter", name: "社群文案", role: "貼文 · 短影音文案" },
  { id: "publisher", name: "發布專員", role: "平台格式 · 排程草稿" },
  { id: "qa-reviewer", name: "內容檢查", role: "品牌 · 事實 · 發布前檢查" },
  { id: "performance-analyst", name: "成效分析", role: "等待平台成效資料" }
];

function freshAgents() {
  return team.map((agent) => ({
    ...agent,
    status: "idle",
    task: agent.id === "leader" ? "等候你的命令" : agent.id === "performance-analyst" ? "等待貼文成效資料" : "等待 Leader 分派"
  }));
}

let state = {
  commandId: null,
  command: "",
  message: "工作室就緒，等候 Leader 接收命令。",
  updatedAt: new Date().toISOString(),
  agents: freshAgents(),
  deliverables: [],
  events: []
};

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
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
  if (size === 0) return {};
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
}

function addEvent(message) {
  state.events.unshift({ message, at: new Date().toISOString() });
  state.events = state.events.slice(0, 20);
}

function updateAgent(update) {
  if (!update || typeof update.agentId !== "string") return;
  if (!VALID_STATUSES.has(update.status)) return;
  const agent = state.agents.find((item) => item.id === update.agentId);
  if (!agent) return;
  agent.status = update.status;
  if (typeof update.task === "string") agent.task = update.task.slice(0, 240);
}

async function handle(request, response) {
  const url = new URL(request.url || "/", "http://localhost");

  if (request.method === "GET" && url.pathname === "/api/health") {
    return sendJson(response, 200, { ok: true, service: "3d-shop-studio" });
  }
  if (request.method === "GET" && url.pathname === "/api/state") {
    return sendJson(response, 200, state);
  }
  if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    const html = await readFile(INDEX_FILE);
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    return response.end(html);
  }

  if (request.method === "POST" && url.pathname === "/api/commands") {
    const body = await readJson(request);
    const command = typeof body.command === "string" ? body.command.trim() : "";
    if (!command) return sendJson(response, 400, { error: "請先輸入要交給 Leader 的命令。" });
    if (command.length > 6000) return sendJson(response, 413, { error: "命令太長，請控制在 6000 字元內。" });

    const commandId = randomUUID();
    state.commandId = commandId;
    state.command = command;
    state.deliverables = [];
    state.agents = freshAgents().map((agent) => ({
      ...agent,
      status: agent.id === "leader" ? "working" : agent.id === "performance-analyst" ? "idle" : "queued",
      task: agent.id === "leader" ? "接收命令並拆解工作" : agent.id === "performance-analyst" ? "等待貼文成效資料" : "等待 Leader 分派"
    }));
    touch("命令已送交 Leader，正在啟動工作流程。");
    addEvent("Leader 收到新命令");

    try {
      const result = await fetch(N8N_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commandId, command })
      });
      if (!result.ok) {
        updateAgent({ agentId: "leader", status: "error", task: "無法啟動 n8n；請確認流程已發佈。" });
        touch("n8n 沒有接受命令。請確認 creative-studio-command 流程已發佈。");
        return sendJson(response, 502, { error: state.message, state });
      }
      touch("Leader 已收到命令，正在分派工作。");
      return sendJson(response, 202, { accepted: true, commandId, state });
    } catch (error) {
      updateAgent({ agentId: "leader", status: "error", task: "無法連線到 n8n。" });
      touch("連不到 n8n。請先啟動服務並發佈工作流程。");
      return sendJson(response, 502, { error: state.message, state });
    }
  }

  if (request.method === "POST" && url.pathname === "/api/events") {
    const body = await readJson(request);
    if (body.commandId && state.commandId && body.commandId !== state.commandId) {
      return sendJson(response, 409, { error: "這是較舊命令的事件，已忽略。" });
    }
    if (Array.isArray(body.agents)) body.agents.forEach(updateAgent);
    if (body.agentId) updateAgent(body);
    if (Array.isArray(body.deliverables)) state.deliverables = body.deliverables.slice(0, 12);
    if (typeof body.command === "string") state.command = body.command.slice(0, 6000);
    if (typeof body.message === "string") {
      touch(body.message.slice(0, 500));
      addEvent(body.message.slice(0, 500));
    } else {
      state.updatedAt = new Date().toISOString();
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

server.listen(PORT, HOST, () => {
  console.log("3D Shop Studio listening on " + HOST + ":" + PORT);
});
