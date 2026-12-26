import test from "node:test";
import assert from "node:assert/strict";
import { persistApiSettings } from "../src/apiSettings.ts";
import { config, emptyScope, sessionKeys } from "../src/writing.ts";
import { apiUrl, payload } from "../src/api.ts";

function library() {
  return {
    endpoint: "https://example.invalid",
    model: "writer",
    ai: {
      profiles: [
        {
          id: "one",
          model: "writer",
          endpoint: "https://example.invalid",
          protocol: "chat",
          apiKey: "sample",
        },
      ],
      global: emptyScope(),
      books: {},
    },
  };
}

test("Responses 修改后立即保存，冷启动恢复同一协议、地址、密钥和模型", () => {
  const lib = library();
  const draft = structuredClone(config(lib));
  draft.profiles[0].protocol = "responses";
  draft.profiles[0].exact = false;
  persistApiSettings(lib, draft, new Map([["one", "sample-next"]]));
  const stored = JSON.stringify(lib);
  sessionKeys.clear();
  const restarted = config(JSON.parse(stored));
  assert.equal(restarted.profiles[0].protocol, "responses");
  assert.equal(restarted.profiles[0].model, "writer");
  assert.equal(sessionKeys.get("one"), "sample-next");
  assert.equal(apiUrl(restarted.profiles[0]).pathname, "/v1/responses");
  assert.ok(
    payload(restarted.profiles[0], [{ role: "user", content: "OK" }]).input,
  );
});

test("所有调用协议都按所选值持久化，API 自动保存不提交其他页面的草稿", () => {
  for (const protocol of ["chat", "responses", "gemini", "anthropic"]) {
    const lib = library();
    const draft = structuredClone(config(lib));
    draft.profiles[0].protocol = protocol;
    draft.global.skills.push({ id: "draft", name: "未保存", content: "草稿" });
    draft.proxy = { enabled: true, host: "localhost", port: 9999 };
    persistApiSettings(lib, draft, new Map([["one", "sample"]]));
    assert.equal(
      JSON.parse(JSON.stringify(lib)).ai.profiles[0].protocol,
      protocol,
    );
    assert.deepEqual(lib.ai.global.skills, []);
    assert.deepEqual(lib.ai.proxy, draft.proxy);
  }
});

test("删除模型时同步去除该模型的密钥和旧分工，保留其他设置", () => {
  const lib = library();
  lib.ai.global.routes.plan = "one";
  const draft = structuredClone(config(lib));
  draft.profiles = [
    { id: "two", endpoint: "", model: "", protocol: "responses" },
  ];
  persistApiSettings(lib, draft, new Map());
  assert.equal(sessionKeys.has("one"), false);
  assert.equal(lib.ai.global.routes.plan, undefined);
  assert.equal(lib.ai.profiles[0].protocol, "responses");
});
