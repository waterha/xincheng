import { test } from "node:test";
import assert from "node:assert/strict";
import { book, volume, chapter } from "../src/model.ts";
import {
  resolve,
  compose,
  builtin,
  taskIds,
  templateError,
  parseBatch,
  emptyScope,
  verifyEndpoint,
} from "../src/writing.ts";
import { bundleSkill } from "../src/skills.ts";

function setup() {
  const b = book("归途", "科幻", 1);
  const v = volume("归航", "归家");
  b.volumes.push(v);
  const prev = chapter("别离", "前文末尾"),
    c = chapter("过桥", "写好的正文");
  prev.memo = "上章纪要";
  c.summary = "桥上看见船只";
  v.chapters = [prev, c];
  b.chapter = c.id;
  const cfg = {
    global: emptyScope(),
    books: { [b.id]: emptyScope() },
    profiles: [
      { id: "default", model: "writer" },
      { id: "editor", model: "editor" },
    ],
  };
  return { b, cfg, local: cfg.books[b.id] };
}
test("任务分工和 Skill 继承，本书可取消绑定或改回默认模型", () => {
  const { cfg, b, local } = setup();
  cfg.global.routes.review = "editor";
  cfg.global.bindings.review = "continuity";
  assert.equal(resolve(cfg, b.id, "draft").profile.model, "writer");
  assert.equal(resolve(cfg, b.id, "review").profile.model, "editor");
  assert.equal(resolve(cfg, b.id, "review").skill.id, "continuity");
  local.routes.review = "default";
  local.bindings.review = "";
  assert.equal(resolve(cfg, b.id, "review").profile.model, "writer");
  assert.equal(resolve(cfg, b.id, "review").skill, undefined);
  assert.equal(resolve(cfg, "other", "review").profile.model, "editor");
});
test("模板按本书、全局、内置顺序生效，变量和写作上下文会加入请求", () => {
  const { cfg, b, local } = setup();
  const target = { book: b, task: "draft", field: "章节正文", value: "现有" };
  cfg.global.templates.draft = { role: "全局角色", guidance: "补写" };
  local.templates.draft = {
    role: "本书角色",
    guidance: "{{title}} · {{chapter}} · {{outline}}",
  };
  local.bindings.draft = "scene";
  const draft = compose(cfg, target, "第三人称");
  assert.match(draft.messages[0].content, /本书角色.*场景化叙事/s);
  assert.match(draft.messages[1].content, /归途 · 过桥 · 桥上看见船只/);
  assert.match(draft.messages[1].content, /上章纪要.*前文末尾.*第三人称/s);
  delete local.templates.draft;
  assert.equal(compose(cfg, target, "").source, "全局");
  delete cfg.global.templates.draft;
  assert.equal(compose(cfg, target, "").source, "内置");
});
test("所有 AI 任务均不读取作品简介，包括简介生成和自定义模板", () => {
  const { b, cfg, local } = setup();
  local.templates.blurb = {
    role: "编辑",
    guidance: "请为{{title}}起草简介。{{value}}",
  };
  for (const task of taskIds) {
    const run = (blurb) => {
      b.blurb = blurb;
      return compose(
        cfg,
        {
          book: b,
          task,
          field: task === "blurb" ? "作品简介" : "目标",
          value: task === "blurb" ? b.blurb : "原文",
        },
        "",
      );
    };
    const baseline = run("");
    const actual = run("不应发送的简介标记");
    assert.deepEqual(actual.messages, baseline.messages, task);
    assert.equal(actual.references, baseline.references);
    assert.ok(!JSON.stringify(actual.messages).includes(b.blurb));
  }
});
test("所有内置模板有效，拒绝未知变量或角色中的占位符", () => {
  for (const id of taskIds) assert.equal(templateError(builtin(id)), "");
  assert.ok(templateError({ role: "a", guidance: "{{bad}}" }));
  assert.ok(templateError({ role: "{{field}}", guidance: "b" }));
});
test("批量拆章只接收有效大纲，不导入正文或额外字段", () => {
  const list = parseBatch('[{"title":"甲","summary":"过河","body":"忽略"}]');
  assert.deepEqual(list, [{ title: "甲", summary: "过河" }]);
  for (const raw of ["[]", "{}", "invalid", '[{"title":"a","summary":" "} ]'])
    assert.throws(() => parseBatch(raw));
});
test("Skill 合并文本引用，阻止目录越界和过大内容", async () => {
  const skill = await bundleSkill(
    "---\nname: 自然叙事\n---\n[示例](references/sample.md)",
    async (path) => {
      assert.equal(path, "references/sample.md");
      return "文字示例";
    },
  );
  assert.equal(skill.name, "自然叙事");
  assert.match(skill.content, /文字示例/);
  await assert.rejects(
    bundleSkill("references/../other.txt", async () => ""),
    /路径/,
  );
  await assert.rejects(bundleSkill("字".repeat(65536), async () => ""));
});
test("模型服务仅允许 HTTPS 或本机 HTTP", () => {
  assert.throws(() => verifyEndpoint("http://external.invalid/"));
  assert.equal(verifyEndpoint("http://localhost:8000/chat").port, "8000");
});
