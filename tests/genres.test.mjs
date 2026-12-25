import { character } from "../src/characters.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { options, tagList } from "../src/genres.ts";
import { book, restore, chapter, volume, workflow } from "../src/model.ts";
import { config, compose, taskIds, stages } from "../src/writing.ts";
import { outlineRequest } from "../src/outlines.ts";

function fixture() {
  const b = book("回声", "悬疑脑洞", 2);
  b.tags = {
    themes: ["规则怪谈", "第一人称"],
    roles: ["神探"],
    plots: ["破案", "时间邮局"],
  };
  b.rules = "每章从一句对话开始";
  b.world = "投递会改变记忆";
  b.background = "邮局曾经失火";
  b.cast = [character("闻风", "害怕黑暗")];
  const a = volume("前夜", "寻找旧信"),
    v = volume("黎明", "追查失火原因");
  const prev = chapter("初见", "邮筒空了。"),
    c = chapter("火花", "门没有锁。");
  prev.memo = "丢失邮票";
  prev.summary = "抵达旧址";
  c.summary = "调查火柴盒";
  a.chapters = [prev];
  v.chapters = [c];
  b.volumes = [a, v];
  b.volume = v.id;
  b.chapter = c.id;
  const cfg = config({ endpoint: "", model: "test" });
  for (const stage in stages) cfg.global.bindings[stage] = "scene";
  return { b, c, cfg, v };
}
test("类型可选项无重复，单独选标签不能跳过主分类", () => {
  for (const choices of Object.values(options))
    assert.equal(new Set(choices).size, choices.length);
  assert.ok(
    options.genre.includes("都市脑洞") &&
      options.themes.includes("第四天灾") &&
      options.roles.includes("女帝") &&
      options.plots.includes("无限流"),
  );
  const { b } = fixture();
  assert.equal(workflow({ ...b, genre: "" }).limit, 0);
});
test("备份恢复自定义主分类与标签，兼容无标签旧书，拒绝格式错误的标签", () => {
  const { b } = fixture();
  const copy = (tags) =>
    restore(
      JSON.stringify({
        format: "xincheng-2",
        book: { ...b, genre: "地方志奇谈", tags },
      }),
    );
  assert.deepEqual(copy(b.tags).tags, b.tags);
  assert.equal(copy(b.tags).genre, "地方志奇谈");
  assert.deepEqual(tagList(copy(undefined)), []);
  assert.throws(() => copy({ themes: [2] }), /标签/);
});
test("各写作任务都包含书籍类型、设定、分卷章纲、阶段 Skill，模板变量可直接使用", () => {
  const { b, cfg, c, v } = fixture();
  for (const task of taskIds) {
    const req = compose(
      cfg,
      { book: b, task, value: c.body, field: "测试" },
      "",
    );
    const [system, user] = req.messages.map((m) => m.content);
    assert.match(system, /线索.*揭晓时机/);
    assert.match(system, /全局写作要求作为全书约束/);
    assert.match(system, /场景化叙事.*动作、对白/s);
    for (const x of [
      b.genre,
      ...tagList(b),
      b.rules,
      b.world,
      b.background,
      b.cast[0].title,
      b.cast[0].background,
      b.volumes[0].summary,
      v.summary,
      c.summary,
    ]) {
      assert.ok(user.includes(x), task + " 缺少 " + x);
    }
  }
  cfg.global.templates.draft = {
    role: "代笔",
    guidance:
      "{{genre}} / {{themes}} / {{roles}} / {{plots}} / {{rules}} / {{world}} / {{background}} / {{cast}} / {{volumeOutline}} / {{outline}}",
  };
  const result = compose(
    cfg,
    { book: b, task: "draft", value: c.body, field: "正文" },
    "",
  );
  assert.ok(
    result.messages[1].content.startsWith(
      "悬疑脑洞 / 规则怪谈、第一人称 / 神探 / 破案、时间邮局 / 每章从一句对话开始 / 投递会改变记忆 / 邮局曾经失火 / 姓名：闻风\n背景：害怕黑暗 / 追查失火原因 / 调查火柴盒",
    ),
  );
  assert.match(result.messages[1].content, /抵达旧址.*丢失邮票.*邮筒空了/s);
  assert.match(result.messages[0].content, /不提前写出后续章节/);
  assert.match(result.references, /5 个标签.*分卷大纲.*章节大纲.*场景化叙事/);
  b.genre = "科幻末世";
  assert.match(
    compose(cfg, { book: b, task: "draft", value: "", field: "正文" }, "")
      .messages[0].content,
    /技术边界/,
  );
});
test("批量拆章锁定目标卷，引用前卷末章、已规划章纲与标签，不误用其他卷正文", () => {
  const { b, v, cfg } = fixture();
  b.volume = b.volumes[0].id;
  const req = outlineRequest(
    cfg,
    b,
    v,
    { start: 2, end: 3, length: 200 },
    [],
    "",
  );
  assert.match(req.messages[0].content, /场景化叙事/);
  const raw = req.messages[1].content;
  assert.match(raw, /时间邮局.*黎明.*调查火柴盒.*抵达旧址/s);
  assert.doesNotMatch(raw, /邮筒空了|门没有锁/);
});
