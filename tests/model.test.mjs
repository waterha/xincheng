import { character } from "../src/characters.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  workflow,
  resumeStep,
  item,
  snapshot,
  book,
  volume,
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
  v.chapters = [chapter("失联", "　　四 月\n"), chapter("信标", "圆。")];
  w.chapters = [chapter("回家", "风")];
  b.volumes = [v, w];
  b.volume = w.id;
  b.chapter = w.chapters[0].id;
  b.step = 3;
  b.rules = "第三人称";
  b.tasks[1] = true;
  return b;
}
function json(b) {
  return JSON.stringify({ format: "xincheng-2", book: b });
}
test("卷内顺序决定全书章号，正文统计排除空白与标题", () => {
  const b = sample();
  assert.equal(words(b), 5);
  assert.deepEqual(
    chapters(b).map((c) => c.title),
    ["失联", "信标", "回家"],
  );
  assert.match(
    manuscript(b),
    /第一卷 木星.*第一章 失联.*第二章 信标.*第二卷 地球.*第三章 回家/s,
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
test("简介随备份恢复，旧书默认为空，不影响工作流、正文和字数", () => {
  const b = sample();
  const before = workflow(b),
    body = manuscript(b),
    count = words(b);
  b.blurb = "作品简介第一段\n第二段";
  assert.equal(restore(json(b)).blurb, b.blurb);
  assert.deepEqual(workflow(b), before);
  assert.equal(manuscript(b), body);
  assert.equal(words(b), count);
  delete b.blurb;
  assert.equal(restore(json(b)).blurb, "");
});
test("删除唯一章节后可以从空卷开始", () => {
  const b = sample();
  b.volumes[1].chapters.shift();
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

function configured() {
  const b = book("归途", "科幻", 0);
  b.rules = "第三人称";
  b.world = "木星轨道";
  b.background = "飞船失去联络";
  b.cast = [character("季云", "负责深空通信", "主角")];
  b.cast[0].gender = "未说明";
  return b;
}
test("设定完成后同时开放大纲和规划，未完成设定仍会阻止继续", () => {
  const b = configured();
  for (const key of ["genre", "world", "rules", "background"]) {
    assert.equal(workflow({ ...b, [key]: "　 " }).limit, 0);
  }
  assert.equal(workflow({ ...b, genre: "未分类" }).limit, 0);
  assert.equal(workflow({ ...b, cast: [] }).limit, 0);
  assert.equal(workflow({ ...b, cast: [character("季云")] }).limit, 0);
  assert.equal(workflow(b).limit, 2);
  b.volumes.push(volume("启程", "出发"), volume("归途"));
  assert.equal(workflow(b).limit, 2);
  b.volumes[1].summary = "回家";
  assert.equal(workflow(b).limit, 2);
});
test("所有卷都有完整的章节大纲才解锁正文，每章都写完才能进入完结", () => {
  const b = configured();
  const first = volume("启程", "出发"),
    last = volume("归途", "回家");
  b.volumes = [first, last];
  assert.equal(workflow(b).limit, 2);
  const start = chapter("离家", "我走了。");
  start.summary = "告别家人";
  first.chapters.push(start);
  assert.equal(workflow(b).limit, 2);
  const c = chapter("", "  ");
  last.chapters.push(c);
  assert.equal(workflow(b).limit, 2);
  c.summary = "从车站回家";
  assert.equal(workflow(b).limit, 2);
  c.title = "回家";
  assert.equal(workflow(b).limit, 3);
  c.body = "我回来了。";
  assert.equal(workflow(b).limit, 4);
  first.chapters.push(chapter());
  assert.equal(workflow(b).limit, 2);
  first.chapters.pop();
  assert.equal(workflow(b).limit, 4);
});
test("旧备份保留原稿，已完结标识和上次打开的位置无法绕过规划", () => {
  const b = configured();
  b.step = 4;
  b.done = true;
  b.outline = "旧稿梗概";
  b.volumes = [volume("归途", "回家")];
  const a = {
    ...item("重逢", "家人团聚"),
    chapters: [chapter("回家", "我回来了。")],
  };
  delete b.volumes[0].chapters;
  b.volumes[0].arcs = [a];
  const saved = restore(JSON.stringify({ format: "xincheng-1", book: b }));
  assert.equal(resumeStep(saved), 2);
  assert.equal(saved.outline, b.outline);
  assert.match(manuscript(saved), /我回来了/);
  assert.match(saved.volumes[0].legacyNotes, /重逢：家人团聚/);
  assert.equal(resumeStep(saved), 2);
  saved.volumes[0].chapters[0].summary = "回家与父母团聚";
  assert.equal(resumeStep(saved), 4);
});
