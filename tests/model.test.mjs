import { test } from "node:test";
import assert from "node:assert/strict";
import {
  snapshot,
  book,
  volume,
  arc,
  chapter,
  current,
  chapters,
  words,
  restore,
  manuscript,
  num,
} from "../src/model.ts";
function sample() {
  const b = book("归途", "科幻", 1);
  const v = volume("木星"),
    w = volume("地球");
  const a = arc("通信"),
    d = arc("登陆"),
    e = arc("尾声");
  a.chapters = [chapter("失联", "　　四 月\n"), chapter("信标", "圆。")];
  d.chapters = [chapter("回家", "风")];
  v.arcs = [a];
  w.arcs = [d, e];
  b.volumes = [v, w];
  b.volume = w.id;
  b.arc = d.id;
  b.chapter = d.chapters[0].id;
  b.step = 3;
  b.rules = "第三人称";
  b.tasks[1] = true;
  return b;
}
function json(b) {
  return JSON.stringify({ format: "xincheng-1", book: b });
}
test("卷篇顺序决定全书章号，正文统计排除空白与标题", () => {
  const b = sample();
  assert.equal(words(b), 5);
  assert.deepEqual(
    chapters(b).map((c) => c.title),
    ["失联", "信标", "回家"],
  );
  assert.match(
    manuscript(b),
    /第一卷 木星.*第一篇 通信.*第一章 失联.*第二章 信标.*第二卷 地球.*第三章 回家/s,
  );
  b.volumes.reverse();
  assert.match(manuscript(b), /第一章 回家.*第三章 信标/s);
  assert.equal(current(b).c.title, "回家");
});
test("导入保留写作位置、设定与校对进度，副本使用独立标识", () => {
  const b = sample(),
    copy = restore(json(b));
  assert.notEqual(copy.id, b.id);
  assert.notEqual(current(copy).c.id, current(b).c.id);
  assert.equal(copy.chapter, current(copy).c.id);
  assert.equal(current(copy).c.title, "回家");
  assert.deepEqual(copy.tasks, b.tasks);
  assert.equal(copy.rules, b.rules);
  assert.equal(manuscript(copy), manuscript(b));
});
test("删除篇目后选中同卷第一篇，可以从空篇开始", () => {
  const b = sample();
  b.volumes[1].arcs.shift();
  assert.equal(current(b).a.title, "尾声");
  assert.equal(current(b).c, undefined);
  b.volumes = [];
  assert.equal(current(b).v, undefined);
  assert.equal(words(b), 0);
});
test("拒绝格式错误和字段缺失的备份", () => {
  assert.throws(() => restore("{}"));
  const b = sample();
  delete current(b).c.body;
  assert.throws(() => restore(json(b)));
});
test("章节版本排除空白和连续重复，保留最新十份并可随书恢复", () => {
  const b = sample(),
    c = current(b).c;
  for (let i = 0; i < 12; i++) {
    c.body = String(i);
    snapshot(c);
    snapshot(c);
  }
  c.body = "  ";
  snapshot(c);
  const versions = current(restore(json(b))).c.versions;
  assert.equal(versions.length, 10);
  assert.equal(versions[0].body, "11");
  assert.equal(versions[9].body, "2");
});
test("中文章节编号", () => {
  assert.deepEqual([1, 10, 11, 20, 99, 100].map(num), [
    "一",
    "十",
    "十一",
    "二十",
    "九十九",
    "100",
  ]);
});
