import { invoke, isTauri } from "@tauri-apps/api/core";
import { cleanGeneratedText } from "./generatedText.ts";

export const protocols = {
  chat: "OpenAI 兼容 · Chat Completions",
  responses: "OpenAI Responses",
  gemini: "Google Gemini",
  anthropic: "Anthropic Messages",
};
type Protocol = keyof typeof protocols;
export const providers: Record<
  string,
  { name: string; endpoint: string; protocol: Protocol }
> = {
  deepseek: {
    name: "DeepSeek",
    endpoint: "https://api.deepseek.com",
    protocol: "chat",
  },
  siliconflow: {
    name: "SiliconFlow（硅基流动）",
    endpoint: "https://api.siliconflow.cn/v1",
    protocol: "chat",
  },
  bigmodel: {
    name: "BigModel（智谱）",
    endpoint: "https://open.bigmodel.cn/api/paas/v4",
    protocol: "chat",
  },
  zhipu: {
    name: "智谱 · Anthropic",
    endpoint: "https://open.bigmodel.cn/api/anthropic",
    protocol: "anthropic",
  },
  openai: {
    name: "OpenAI",
    endpoint: "https://api.openai.com",
    protocol: "chat",
  },
  xai: {
    name: "xAI（Grok）",
    endpoint: "https://api.x.ai/v1",
    protocol: "chat",
  },
  gemini: {
    name: "Google Gemini",
    endpoint: "https://generativelanguage.googleapis.com",
    protocol: "gemini",
  },
  opencode: {
    name: "OpenCode Go",
    endpoint: "https://opencode.ai/inference/go/openai/v1",
    protocol: "chat",
  },
  novelai: {
    name: "NovelAI",
    endpoint: "https://text.novelai.net/oa",
    protocol: "chat",
  },
  ollama: {
    name: "Ollama（本地）",
    endpoint: "http://localhost:11434/v1",
    protocol: "chat",
  },
  lmstudio: {
    name: "LM Studio（本地）",
    endpoint: "http://127.0.0.1:1234/v1",
    protocol: "chat",
  },
  custom: { name: "自定义", endpoint: "", protocol: "chat" },
};

export type Profile = {
  id: string;
  model: string;
  endpoint: string;
  apiKey?: string;
  name?: string;
  provider?: string;
  protocol?: Protocol;
  exact?: boolean;
  temperature?: number;
  context?: number;
  capacity?: number;
  maxTokens?: number;
  reasoning?: "low" | "medium" | "high";
  catalogContext?: number;
  catalogCapacity?: number;
};
type Message = { role: string; content: string };
export type ModelInfo = { id: string; context?: number; capacity?: number };
export type NetworkProxy = { enabled: boolean; host: string; port: number };
let networkProxy: NetworkProxy = { enabled: false, host: "", port: 7890 };
export function setNetworkProxy(proxy?: NetworkProxy) {
  networkProxy = proxy ?? { enabled: false, host: "", port: 7890 };
}

export function verifyEndpoint(endpoint: string) {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw Error("请填写完整的 API 地址，包含 https:// 或本机 http://。");
  }
  if (
    url.username ||
    url.password ||
    url.hash ||
    [...url.searchParams.keys()].some((k) =>
      /key|token|auth|secret|credential|password|signature/i.test(k),
    ) ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
  )
    throw Error("请使用 HTTPS 或本机地址，勿在地址中填写凭据。");
  return url;
}

// Profiles saved before the introduction of Base URL used an exact POST URL.
export function usesExactUrl(p: Profile) {
  return p.exact ?? (!p.protocol && !!p.endpoint);
}
export function apiUrl(p: Profile, list = false) {
  const url = verifyEndpoint(p.endpoint);
  if (usesExactUrl(p) && !list) return url;
  let path = url.pathname
    .replace(/\/+$/, "")
    .replace(
      /\/(?:chat\/completions|responses|messages|models(?:\/[^/]+:generateContent)?)$/i,
      "",
    );
  if (p.protocol === "gemini") {
    if (!/\/v\d+(?:beta\d*|alpha\d*)?$/.test(path)) path += "/v1beta";
    path += "/models";
    if (!list) {
      const model = p.model.trim().replace(/^models\//, "");
      if (!model || /[/?#]/.test(model))
        throw Error("请填写有效的 Gemini 模型名称。");
      path += "/" + encodeURIComponent(model) + ":generateContent";
    }
  } else {
    if (p.protocol === "anthropic") {
      if (!path.endsWith("/v1")) path += "/v1";
    } else if (!path || (url.hostname === "text.novelai.net" && path === "/oa"))
      path += "/v1";
    path += list
      ? "/models"
      : p.protocol === "anthropic"
        ? "/messages"
        : p.protocol === "responses"
          ? "/responses"
          : "/chat/completions";
  }
  url.pathname = path;
  return url;
}

export function validateProfile(p: Profile) {
  if (!p.model.trim() || !p.endpoint.trim())
    throw Error("请补全 API 地址和模型名称。");
  apiUrl(p);
  for (const n of [p.context, p.maxTokens, p.capacity]) {
    if (n !== undefined && (!Number.isSafeInteger(n) || n < 1))
      throw Error("上下文窗口和输出限制须为正整数。");
  }
  if (
    p.temperature !== undefined &&
    !(
      p.temperature >= 0 &&
      p.temperature <= (p.protocol === "anthropic" ? 1 : 2)
    )
  )
    throw Error(
      "温度应在 0 至 " + (p.protocol === "anthropic" ? 1 : 2) + " 之间。",
    );
}

// Reference values from the local Pagekin provider catalog. A live catalog takes priority.
const glm = [
  "glm-4.5",
  "glm-4.5-air",
  "glm-4.6",
  "glm-4.7",
  "glm-4.7-flashx",
  "glm-5-turbo",
  "glm-5",
  "glm-5.3",
].map((id) => ({
  id,
  capacity: id === "glm-5.3" ? 131072 : 65536,
  context: id === "glm-5.3" ? 1000000 : undefined,
}));
const presetModels: Record<string, ModelInfo[]> = {
  bigmodel: glm,
  zhipu: glm,
  openai: [
    { id: "gpt-4.1", context: 1047576, capacity: 32768 },
    { id: "gpt-4.1-2025-04-14", context: 1047576, capacity: 32768 },
    { id: "o3", context: 200000, capacity: 100000 },
    { id: "gpt-4o", context: 128000, capacity: 16384 },
    { id: "gpt-4o-mini", context: 128000, capacity: 16384 },
    { id: "gpt-4-turbo", context: 128000, capacity: 4096 },
    { id: "gpt-3.5-turbo", context: 16385, capacity: 4096 },
  ],
  xai: [{ id: "grok-4.5", context: 500000, capacity: 8192 }],
  siliconflow: [
    { id: "deepseek-ai/DeepSeek-V4-Flash", context: 1000000, capacity: 393000 },
    { id: "deepseek-ai/DeepSeek-V4.1-Flash" },
    { id: "deepseek-ai/DeepSeek-V4-Pro", context: 1000000, capacity: 393000 },
    { id: "Qwen/Qwen3.8-27B", context: 262144, capacity: 16384 },
  ],
  deepseek: ["deepseek-v4-flash", "deepseek-v4-pro"].map((id) => ({
    id,
    context: 1000000,
    capacity: 384000,
  })),
  gemini: [
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-pro-preview",
    "gemini-3-flash-preview",
  ].map((id) => ({ id, context: 1048576, capacity: 65536 })),
};
export function suggestions(p: Profile) {
  return presetModels[p.provider ?? ""] ?? [];
}
export function reference(p: Profile) {
  return suggestions(p).find((x) => x.id === p.model.trim());
}
export function outputLimit(p: Profile) {
  const n = Math.min(
    p.maxTokens ?? Infinity,
    p.capacity ?? Infinity,
    p.catalogCapacity ?? reference(p)?.capacity ?? Infinity,
  );
  return Number.isFinite(n) ? n : undefined;
}

function headers(p: Profile, key: string) {
  const h: Record<string, string> = {};
  if (p.protocol === "anthropic") {
    h["anthropic-version"] = "2023-06-01";
    h["anthropic-dangerous-direct-browser-access"] = "true";
    if (key) h["x-api-key"] = key;
  } else if (p.protocol === "gemini") {
    if (key) h["x-goog-api-key"] = key;
  } else if (key) h.Authorization = "Bearer " + key;
  return h;
}

export function payload(p: Profile, messages: Message[]) {
  validateProfile(p);
  const model = p.model.trim(),
    temperature = p.temperature;
  // A model's advertised capacity alone isn't a request to generate that much text.
  let limit =
    p.maxTokens !== undefined || p.capacity !== undefined
      ? outputLimit(p)
      : undefined;
  if (p.protocol === "anthropic" && limit === undefined)
    limit = Math.min(4096, outputLimit(p) ?? Infinity);
  const context = p.context ?? p.catalogContext ?? reference(p)?.context;
  if (context) {
    // Estimate only the available output budget. Never cut the manuscript.
    const used = messages.reduce(
      (n, m) =>
        n +
        6 +
        Math.ceil(m.content.replace(/[^\x00-\x7f]/g, "xxxx").length / 4),
      0,
    );
    if (used >= context)
      throw Error(
        "预计输入已超出上下文窗口，请缩短内容、减少生成章节数或调整窗口。",
      );
    if (limit !== undefined || p.protocol === "anthropic")
      limit = Math.min(limit ?? 4096, context - used);
  }
  const system =
    messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n") || undefined;
  const input = messages.filter((m) => m.role !== "system");
  switch (p.protocol) {
    case "responses":
      return {
        model,
        instructions: system,
        input,
        store: false,
        temperature,
        max_output_tokens: limit,
        reasoning: p.reasoning ? { effort: p.reasoning } : undefined,
      };
    case "anthropic":
      return {
        model,
        system,
        messages: input,
        temperature,
        max_tokens: limit ?? 4096,
      };
    case "gemini":
      return {
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents: input.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        generationConfig: { temperature, maxOutputTokens: limit },
      };
    default:
      return {
        model,
        messages,
        temperature,
        reasoning_effort: p.reasoning,
        ...(p.reasoning || /^(o[1-9]|gpt-5)/i.test(model)
          ? { max_completion_tokens: limit }
          : { max_tokens: limit }),
      };
  }
}

function failure(status: number, detail: string) {
  let hint = "请检查调用协议、模型名称和高级设置。";
  if (
    /context.length|context.window|too many tokens|上下文/i.test(detail) ||
    status === 413
  )
    hint = "超过模型上下文窗口，请减少输入或输出字数。";
  else if (status === 401 || status === 403)
    hint = "请检查 API Key 及模型访问权限。";
  else if (status === 402) hint = "账户额度不足，请检查余额。";
  else if (status === 404) hint = "请核对 Base URL、调用协议和模型名称。";
  else if (status === 429)
    hint = "已达到频率或额度限制，请稍后重试并检查余额。";
  else if (status >= 500) hint = "模型服务暂时不可用，请稍后重试。";
  return Error("请求失败（" + status + "），" + hint);
}

async function request(
  url: URL,
  p: Profile,
  key: string,
  signal: AbortSignal,
  body?: object,
) {
  const native = isTauri();
  const requestHeaders = {
    ...headers(p, key.trim()),
    ...(body ? { "Content-Type": "application/json" } : {}),
  };
  let status: number;
  let text: string;
  try {
    if (native) {
      const result = await invoke<{ status: number; body: string }>(
        "api_request",
        {
          url: url.href,
          method: body ? "POST" : "GET",
          headers: requestHeaders,
          body: body ? JSON.stringify(body) : null,
          proxy: networkProxy,
        },
      );
      status = result.status;
      text = result.body;
    } else {
      const res = await fetch(url, {
        method: body ? "POST" : "GET",
        signal,
        redirect: "error",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        headers: requestHeaders,
        body: JSON.stringify(body),
      });
      status = res.status;
      text = await res.text();
    }
  } catch (e) {
    if (signal.aborted) throw signal.reason;
    if (native) {
      const detail =
        typeof e === "string" ? e : (e as Error)?.message || "本机网络请求失败";
      throw Error("连接 API 失败：" + detail);
    }
    throw Error("无法连接，请检查网络、服务地址和跨域权限（CORS）。");
  }
  if (status < 200 || status >= 300) throw failure(status, text);
  if (text.trimStart().startsWith("<"))
    throw Error("接口返回了网页，请填写 API 地址并检查路径。");
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error("接口未返回有效 JSON，请检查调用协议。");
  }
  if (data?.error) throw failure(data.error.code || status, text);
  return data;
}

export async function completion(
  p: Profile,
  key: string,
  messages: Message[],
  signal: AbortSignal,
) {
  const data = await request(apiUrl(p), p, key, signal, payload(p, messages));
  let result: unknown;
  switch (p.protocol) {
    case "responses":
      result =
        data?.output_text ||
        data?.output
          ?.filter(
            (x: { type?: string; role?: string }) =>
              x.type === "message" && (!x.role || x.role === "assistant"),
          )
          .flatMap((x: { content?: unknown[] }) => x.content ?? [])
          .filter((x: { type: string }) => x.type === "output_text")
          .map((x: { text: string }) => x.text)
          .join("");
      break;
    case "anthropic":
      result = data?.content
        ?.filter((x: { type: string }) => x.type === "text")
        .map((x: { text: string }) => x.text)
        .join("");
      break;
    case "gemini":
      result = data?.candidates?.[0]?.content?.parts
        ?.filter((x: { thought?: boolean }) => !x.thought)
        .map((x: { text: string }) => x.text)
        .join("");
      break;
    default:
      result = data?.choices?.[0]?.message?.content;
      if (Array.isArray(result))
        result = result
          .filter(
            (part: { type?: string; thought?: boolean }) =>
              ["text", "output_text"].includes(part.type ?? "") &&
              !part.thought,
          )
          .map((part: { text?: string }) =>
            typeof part.text === "string" ? part.text : "",
          )
          .join("");
  }
  if (typeof result !== "string" || !result.trim())
    throw Error("没有收到有效正文，请检查模型、输出限制和调用协议。");
  return cleanGeneratedText(result);
}

function positive(n: unknown) {
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0
    ? n
    : undefined;
}
export async function listModels(p: Profile, key: string, signal: AbortSignal) {
  const url = apiUrl(p, true);
  const models = new Map<string, ModelInfo>();
  for (let page = 0; page < 10; page++) {
    const data = await request(url, p, key, signal);
    const rows = data?.data ?? data?.models ?? data;
    if (!Array.isArray(rows)) break;
    for (const row of rows) {
      if (
        p.protocol === "gemini" &&
        Array.isArray(row?.supportedGenerationMethods) &&
        !row.supportedGenerationMethods.includes("generateContent")
      )
        continue;
      const name = typeof row === "string" ? row : (row?.id ?? row?.name);
      if (typeof name !== "string" || !name.trim()) continue;
      const id = p.protocol === "gemini" ? name.replace(/^models\//, "") : name;
      models.set(id, {
        id,
        context: positive(
          row.context_length ??
            row.context_window ??
            row.inputTokenLimit ??
            row.max_model_len,
        ),
        capacity: positive(
          row.max_output_tokens ??
            row.outputTokenLimit ??
            row.top_provider?.max_completion_tokens,
        ),
      });
    }
    if (p.protocol === "gemini" && data.nextPageToken)
      url.searchParams.set("pageToken", data.nextPageToken);
    else if (p.protocol === "anthropic" && data.has_more && data.last_id)
      url.searchParams.set("after_id", data.last_id);
    else break;
  }
  if (!models.size) throw Error("未获取到可用模型，请手动输入模型名称。");
  return [...models.values()].sort((a, b) => a.id.localeCompare(b.id));
}
