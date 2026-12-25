import test from "node:test";
import assert from "node:assert/strict";
import { book, volume, chapter } from "../src/model.ts";
import { applyVolumeOutlines, validVolumeRange } from "../src/volumes.ts";
import { compose, config, parseVolumeBatch } from "../src/writing.ts";

test("指定第二卷只更新第二卷并保留原章节、正文和历史", () => {
  const b = book("范围", "悬疑", 0);
  b.volumes = [
    volume("一", "原一"),
    volume("二", "原二"),
    volume("三", "原三"),
  ];
  const target = b.volumes[1];
  const c = chapter("旧章", "正文");
  c.versions.push({ body: "历史正文", date: 1 });
  target.chapters.push(c);
  const original = structuredClone(b.volumes);
  applyVolumeOutlines(b, { start: 2, end: 2, length: 1000 }, [
    { title: "新二", summary: "字".repeat(1000) },
  ]);
  assert.equal(b.volumes.length, 3);
  assert.equal(b.volumes[1], target);
  assert.equal(target.title, "新二");
  assert.deepEqual(target.chapters, original[1].chapters);
  assert.deepEqual(b.volumes[0], original[0]);
  assert.deepEqual(b.volumes[2], original[2]);
});

test("按卷号补空卷、扩展范围，非法范围不修改书稿", () => {
  const b = book("范围", "悬疑", 0);
  const summary = "字".repeat(1000);
  applyVolumeOutlines(b, { start: 2, end: 3, length: 1000 }, [
    { title: "二", summary },
    { title: "三", summary },
  ]);
  assert.deepEqual(
    b.volumes.map((v) => v.title),
    ["", "二", "三"],
  );
  const original = structuredClone(b);
  assert.equal(validVolumeRange({ start: 3, end: 2, length: 1000 }), false);
  assert.throws(() =>
    applyVolumeOutlines(b, { start: 1, end: 2, length: 1000 }, [
      { title: "一", summary },
    ]),
  );
  assert.deepEqual(b, original);
});

test("自定义模板下仍限定起止卷号并拒绝模型返回错位卷号", () => {
  const b = book("范围", "悬疑", 0);
  const cfg = config({ endpoint: "", model: "test" });
  cfg.global.templates.volumeBatch = {
    role: "写作助手",
    guidance: "生成{{volumeStart}}至{{volumeEnd}}卷",
  };
  const result = compose(
    cfg,
    {
      book: b,
      task: "volumeBatch",
      field: "分卷大纲",
      value: "",
      count: 1,
      volumeRange: { start: 2, end: 2, length: 1000 },
    },
    "",
  );
  assert.match(result.messages[0].content, /仅生成第 2 卷至第 2 卷/);
  assert.match(result.messages[1].content, /生成2至2卷/);
  const raw = JSON.stringify([
    { number: 2, title: "二", summary: "字".repeat(1000) },
  ]);
  assert.equal(parseVolumeBatch(raw, 1, 1000, 2).length, 1);
  assert.throws(() => parseVolumeBatch(raw, 1, 1000, 1));
});

test("单卷 AI 辅助将目标字数传入模板和系统要求，其他任务不受影响", () => {
  const b = book("单卷", "悬疑", 0);
  const cfg = config({ endpoint: "", model: "test" });
  cfg.global.templates.volume = { role: "写作助手", guidance: "扩写本卷至约{{length}}字" };
  const target = { book: b, task: "volume", field: "本卷走向", value: "追查失踪案", volumeLength: 2300 };
  const result = compose(cfg, target, "");
  assert.match(result.messages[0].content, /目标约 2300 字/);
  assert.match(result.messages[1].content, /扩写本卷至约2300字/);
  const other = compose(cfg, { ...target, task: "world" }, "");
  assert.doesNotMatch(other.messages[0].content, /目标约 2300 字/);
});
