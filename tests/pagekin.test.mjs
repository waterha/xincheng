import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installPack, pagekin, pagekinOptions } from "../src/pagekin.ts";
import {
  builtins,
  compose,
  resolve,
  emptyScope,
  config,
} from "../src/writing.ts";

const pack = JSON.parse(
  readFileSync(
    new URL("../public/pagekin/skills.json", import.meta.url),
    "utf8",
  ),
);
const cfg = config({ model: "mock", endpoint: "" });
test("Pagekin 八项规则可重复装载，保留两种语言和星程原有绑定", () => {
  installPack(pack);
  installPack(pack);
  assert.equal(pagekin.length, 8);
  assert.equal(pagekinOptions.length, 16);
  assert.equal(
    new Set([...pagekinOptions, ...builtins].map((x) => x.id)).size,
    20,
  );
  assert.deepEqual(
    pagekin.map((p) => p.zh.name),
    [
      "长篇连续性与场景推进",
      "自然语言润色",
      "AI 写作痕迹审阅",
      "章节审阅",
      "脑暴创意",
      "角色分析",
      "连续性检查",
      "写作教练",
    ],
  );
  cfg.global.bindings.review = "continuity";
  assert.equal(resolve(cfg, undefined, "review").skill.id, "continuity");
});
test("推荐阶段绑定会把所选语言的完整原文带入对应任务", () => {
  installPack(pack);
  const taskByStage = { plan: "blueprint", review: "review", revise: "revise" };
  for (const [i, pair] of pagekin.entries()) {
    for (const [key, language] of [
      ["zh", "zh-CN"],
      ["en", "en-US"],
    ]) {
      const skill = pair[key];
      const task = taskByStage[skill.stage];
      cfg.global.bindings[skill.stage] = skill.id;
      const result = compose(cfg, { task, field: "测试", value: "" }, "");
      assert.equal(result.skill.id, skill.id);
      assert.ok(
        result.messages[0].content.includes(
          pack.skills[i].localizedContent[language],
        ),
      );
    }
  }
});
test("允许本书单独换规则或停用，全局绑定不受影响", () => {
  installPack(pack);
  const local = (cfg.books.first = emptyScope());
  cfg.global.bindings.plan = pagekin[0].zh.id;
  local.bindings.plan = pagekin[4].en.id;
  assert.equal(
    resolve(cfg, "first", "batch").skill.id,
    "pagekin:brainstorm:en",
  );
  local.bindings.plan = "";
  assert.equal(resolve(cfg, "first", "batch").skill, undefined);
  assert.equal(
    resolve(cfg, "second", "batch").skill.id,
    "pagekin:long-form-continuity",
  );
});
test("无效或重复的规则包不会污染已加载的库", () => {
  installPack(pack);
  assert.throws(() =>
    installPack({ skills: [pack.skills[0], pack.skills[0]] }),
  );
  assert.equal(pagekin.length, 8);
});
