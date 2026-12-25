import { test } from "node:test";
import assert from "node:assert/strict";
import {
  book,
  volume,
  chapter,
  firstNumber,
  snapshot,
  migrateBook,
  manuscript,
} from "../src/model.ts";
import { config, parseBatch } from "../src/writing.ts";
import {
  inspectRange,
  applyOutlines,
  outlineRequest,
} from "../src/outlines.ts";
function setup() {
  const b = book("远航", "科幻", 0);
  const first = volume("出航", "启程"),
    v = volume("回家", "追查失联信号");
  b.volumes = [first, v];
  first.chapters = [chapter("开端", "正文")];
  v.chapters = [chapter("旧标题", "不可丢失")];
  v.chapters[0].memo = "纪要";
  snapshot(v.chapters[0]);
  return { b, v, first };
}
const range = { start: 2, end: 3, length: 350 };
const entries = [
  { title: "信号", summary: "破解信号" },
  { title: "冰原", summary: "前往极地" },
];
test("重叠章号只更新标题和大纲，保留原章标识、正文、纪要及历史版本", () => {
  const { b, v } = setup();
  const before = structuredClone(v.chapters[0]);
  assert.equal(inspectRange(b, v, range).overlap, 1);
  const result = applyOutlines(b, v, range, entries);
  assert.deepEqual(result, { ...before, ...entries[0] });
  assert.equal(v.chapters.length, 2);
  assert.equal(v.chapters[1].body, "");
  assert.match(manuscript(b), /第二章 信号.*第三章 冰原/s);
});
test("非法起止或字数、越过卷首和不完整草案均不能写入", () => {
  const { b, v } = setup(),
    copy = structuredClone(b);
  for (const patch of [
    { start: 1 },
    { start: 4 },
    { length: 0 },
    { end: 3.5 },
    { length: -12 },
  ])
    assert.throws(() => applyOutlines(b, v, { ...range, ...patch }, entries));
  assert.throws(() => applyOutlines(b, v, range, entries.slice(1)));
  assert.deepEqual(b, copy);
});
test("跳号保留空章，在前卷补章会顺延后卷", () => {
  const { b, v, first } = setup();
  const r = { start: 3, end: 3, length: 100 };
  assert.equal(inspectRange(b, first, r).gap, 1);
  applyOutlines(b, first, r, entries.slice(0, 1));
  assert.equal(first.chapters[1].title, "");
  assert.equal(firstNumber(b, v), 4);
});
test("按卷走向与目标字数生成，分批保留前情，不依赖当前选中的卷", () => {
  const { b, v } = setup(),
    cfg = config({ model: "planner", endpoint: "" });
  const r = { ...range, end: 13 };
  const req = outlineRequest(cfg, b, v, r, [], "留有悬念");
  assert.equal(req.start, 2);
  assert.equal(req.end, 11);
  assert.match(req.messages[0].content, /350 字/);
  assert.match(req.messages[1].content, /追查失联信号.*留有悬念/s);
  const tail = outlineRequest(cfg, b, v, r, Array(10).fill(entries[1]), "");
  assert.equal(tail.start, 12);
  assert.equal(tail.end, 13);
  assert.match(tail.messages[1].content, /前往极地/);
});
test("检测模型遗漏章节、数量不符和错位章号", () => {
  assert.throws(() => parseBatch(JSON.stringify(entries), 2, 4));
  assert.throws(() =>
    parseBatch(JSON.stringify(entries.map((x) => ({ ...x, number: 3 }))), 2, 3),
  );
  assert.deepEqual(parseBatch(JSON.stringify(entries), 2, 3), entries);
});
test("旧书迁移保持原始章节顺序并可重复运行", () => {
  const { b, v } = setup();
  const original = v.chapters[0];
  delete v.chapters;
  v.arcs = [
    { title: "旧篇名", summary: "原走向", chapters: [original] },
    { title: "第二篇", summary: "重逢", chapters: [chapter("后记")] },
  ];
  b.arc = "old";
  migrateBook(b);
  migrateBook(b);
  assert.equal(v.chapters[0], original);
  assert.equal(v.chapters[1].title, "后记");
  assert.match(v.legacyNotes, /旧篇名：原走向/);
  assert.equal(v.arcs, undefined);
});
