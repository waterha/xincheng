import { test } from "node:test";
import assert from "node:assert/strict";
import {
  apiUrl,
  completion,
  listModels,
  outputLimit,
  payload,
  providers,
  verifyEndpoint,
} from "../src/api.ts";
import { resolve, emptyScope } from "../src/writing.ts";

const legacy = {
  id: "default",
  model: "writer",
  endpoint: "https://example.invalid/gateway/generate",
};
const profile = (protocol, extra = {}) => ({
  ...legacy,
  endpoint: "https://example.invalid",
  protocol,
  ...extra,
});
const messages = [
  { role: "system", content: "规则" },
  { role: "user", content: "书稿" },
];
const signal = new AbortController().signal;

test("桌面原生错误保留字符串详情，不误报浏览器 CORS", async (t) => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldNative = Object.getOwnPropertyDescriptor(globalThis, "isTauri");
  Object.defineProperty(globalThis, "isTauri", {
    value: true,
    configurable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: {
      __TAURI_INTERNALS__: {
        invoke: async () => {
          throw "读取响应失败：WinHTTP 12029";
        },
      },
    },
    configurable: true,
  });
  t.after(() => {
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else delete globalThis.window;
    if (oldNative) Object.defineProperty(globalThis, "isTauri", oldNative);
    else delete globalThis.isTauri;
  });
  await assert.rejects(
    completion(profile("responses"), "sample", messages, signal),
    (error) => {
      assert.match(error.message, /WinHTTP 12029/);
      assert.doesNotMatch(error.message, /CORS/);
      return true;
    },
  );
});

test("默认模型按排序更新，已绑定的旧配置仍按 ID 使用完整 URL", () => {
  const newer = profile("responses", { id: "next" });
  const cfg = { global: emptyScope(), books: {}, profiles: [newer, legacy] };
  cfg.global.routes.draft = "default";
  assert.equal(resolve(cfg, "a", "review").profile, newer);
  assert.equal(resolve(cfg, "a", "draft").profile, legacy);
  assert.equal(apiUrl(legacy).href, legacy.endpoint);
  assert.equal(
    apiUrl({ ...legacy, exact: false }).pathname,
    "/gateway/generate/chat/completions",
  );
});

test("服务商前缀、完整路径、本机地址与凭据检查", () => {
  assert.equal(Object.keys(providers).length, 12);
  for (const preset of Object.values(providers)) {
    if (!preset.endpoint) continue;
    const p = { ...legacy, ...preset };
    assert.ok(apiUrl(p, true).pathname.endsWith("/models"));
    const url = apiUrl(p);
    assert.equal(apiUrl({ ...p, endpoint: url.href }).href, url.href);
  }
  assert.equal(
    apiUrl({ ...legacy, ...providers.zhipu }).pathname,
    "/api/anthropic/v1/messages",
  );
  assert.equal(
    apiUrl({ ...legacy, ...providers.bigmodel }).pathname,
    "/api/paas/v4/chat/completions",
  );
  assert.equal(
    apiUrl({ ...legacy, ...providers.novelai }).pathname,
    "/oa/v1/chat/completions",
  );
  for (const bad of [
    "https://user:pass@remote.invalid",
    "https://x.invalid?api_key=secret",
    "http://remote.invalid",
    "file:///foo",
    "https://x.invalid#secret",
  ])
    assert.throws(() => verifyEndpoint(bad));
});

const cases = [
  [
    "chat",
    "/v1/chat/completions",
    "Authorization",
    "Bearer sample",
    { choices: [{ message: { content: "正文" } }] },
  ],
  [
    "responses",
    "/v1/responses",
    "Authorization",
    "Bearer sample",
    {
      output: [
        { type: "reasoning" },
        { type: "message", content: [{ type: "output_text", text: "正文" }] },
      ],
    },
  ],
  [
    "gemini",
    "/v1beta/models/writer:generateContent",
    "x-goog-api-key",
    "sample",
    {
      candidates: [
        {
          content: {
            parts: [{ thought: true, text: "隐去" }, { text: "正文" }],
          },
        },
      ],
    },
  ],
  [
    "anthropic",
    "/v1/messages",
    "x-api-key",
    "sample",
    {
      content: [
        { type: "thinking", thinking: "隐去" },
        { type: "text", text: "正文" },
      ],
    },
  ],
];
for (const [protocol, path, auth, key, response] of cases)
  test(protocol + " 的鉴权、请求参数、系统指令与正文解析", async (t) => {
    const p = profile(protocol, { maxTokens: 1024, temperature: 0 });
    t.mock.method(globalThis, "fetch", async (url, init) => {
      assert.equal(url.href, "https://example.invalid" + path);
      assert.equal(init.headers[auth], key);
      assert.equal(init.redirect, "error");
      assert.ok(!init.body.includes("sample"));
      const b = JSON.parse(init.body);
      assert.equal(b.generationConfig?.temperature ?? b.temperature, 0);
      if (protocol === "gemini") {
        assert.equal(b.systemInstruction.parts[0].text, "规则");
        assert.equal(b.contents[0].parts[0].text, "书稿");
        assert.equal(b.generationConfig.maxOutputTokens, 1024);
      } else if (protocol === "responses") {
        assert.equal(b.instructions, "规则");
        assert.deepEqual(b.input, messages.slice(1));
        assert.equal(b.max_output_tokens, 1024);
      } else {
        assert.equal(b.max_tokens, 1024);
        if (protocol === "anthropic") {
          assert.equal(b.system, "规则");
          assert.deepEqual(b.messages, messages.slice(1));
        } else assert.deepEqual(b.messages, messages);
      }
      return Response.json(response);
    });
    assert.equal(await completion(p, "sample", messages, signal), "正文");
  });

test("限定输出、校验上下文与推理参数，优先采用服务商容量", () => {
  const p = profile("responses", {
    provider: "openai",
    model: "gpt-4o",
    maxTokens: 20000,
    capacity: 19000,
    reasoning: "medium",
  });
  assert.equal(outputLimit(p), 16384);
  assert.equal(outputLimit({ ...p, catalogCapacity: 17500 }), 17500);
  assert.equal(payload(p, messages).reasoning.effort, "medium");
  assert.equal(payload({ ...p, context: 100 }, messages).max_output_tokens, 84);
  assert.throws(() => payload({ ...p, context: 5 }, messages), /上下文/);
  assert.throws(() => payload({ ...p, temperature: -1 }, messages), /温度/);
  assert.throws(() => payload({ ...p, maxTokens: 1.1 }, messages), /正整数/);
});

test("兼容接口只采用最终内容，不合并 reasoning_content 或内容块中的思考信息", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [
        {
          message: {
            reasoning_content: "metadata",
            content: [
              { type: "thinking", text: "metadata" },
              { type: "text", thought: true, text: "metadata" },
              { type: "text", text: "中文正文" },
            ],
          },
        },
      ],
    }),
  );
  assert.equal(
    await completion(profile("chat"), "", messages, signal),
    "中文正文",
  );
});

test("Responses 忽略非 message 条目，即使其内容标为 output_text", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      output: [
        {
          type: "reasoning",
          content: [{ type: "output_text", text: "metadata" }],
        },
        {
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: "中文正文" }],
        },
      ],
    }),
  );
  assert.equal(
    await completion(profile("responses"), "", messages, signal),
    "中文正文",
  );
});

test("正文通道混入英文过程说明时只返回中文成稿，仅返回思考字段时报错", async (t) => {
  const mocked = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [
        {
          message: {
            content:
              "**Planned first volume outline**\nExample metadata.现实世界的时间突然静止。",
          },
        },
      ],
    }),
  );
  assert.equal(
    await completion(profile("chat"), "", messages, signal),
    "现实世界的时间突然静止。",
  );
  mocked.mock.mockImplementation(async () =>
    Response.json({
      choices: [{ message: { reasoning_content: "metadata" } }],
    }),
  );
  await assert.rejects(
    completion(profile("chat"), "", messages, signal),
    /有效正文/,
  );
});

test("Gemini 目录能翻页、去重并过滤非生成模型", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url.pathname, "/v1beta/models");
    assert.equal(init.headers["x-goog-api-key"], "sample");
    if (calls++ === 0)
      return Response.json({
        models: [
          {
            name: "models/embed",
            supportedGenerationMethods: ["embedContent"],
          },
          { name: "models/novel" },
        ],
        nextPageToken: "next",
      });
    assert.equal(url.searchParams.get("pageToken"), "next");
    return Response.json({
      models: [
        {
          name: "models/novel",
          inputTokenLimit: 12000,
          outputTokenLimit: 8192,
        },
      ],
    });
  });
  assert.deepEqual(await listModels(profile("gemini"), "sample", signal), [
    { id: "novel", context: 12000, capacity: 8192 },
  ]);
});

test("本地模型空密钥免鉴权，鉴权失败和网页响应给出可操作提示", async (t) => {
  const p = { ...legacy, ...providers.ollama };
  const replies = [
    Response.json({ data: [{ id: "local", context_length: 4000 }] }),
    new Response("secret", { status: 401 }),
    new Response("<html/>"),
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.headers.Authorization, undefined);
    return replies.shift();
  });
  assert.equal((await listModels(p, "", signal))[0].context, 4000);
  await assert.rejects(
    completion(p, "", messages, signal),
    (e) => /API Key/.test(e.message) && !e.message.includes("secret"),
  );
  await assert.rejects(completion(p, "", messages, signal), /网页/);
});
