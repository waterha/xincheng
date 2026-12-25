import test from "node:test";
import assert from "node:assert/strict";
import {
  book,
  chapter,
  volume,
  chapters,
  unassignedVolume,
  workflow,
  backup,
  restore,
} from "../src/model.ts";
import { character } from "../src/characters.ts";
import {
  assignChapterRange,
  assignedVolumes,
  applyVolumeOutlines,
} from "../src/volumes.ts";

function fixture() {
  const b = book("先规划", "悬疑", 0);
  Object.assign(b, { rules: "第三人称", world: "现实", background: "旧案" });
  const person = character("沈砚", "", "主角");
  person.gender = "男";
  b.cast = [person];
  const pending = unassignedVolume(b);
  for (let n = 1; n <= 6; n++) {
    const c = chapter(`章节${n}`, `正文${n}`);
    Object.assign(c, {
      summary: `章纲${n}`,
      memo: `纪要${n}`,
      review: `审稿${n}`,
      versions: [{ body: `历史${n}`, date: n }],
    });
    pending.chapters.push(c);
  }
  b.volume = pending.id;
  b.chapter = pending.chapters[4].id;
  return b;
}

test("先规划后按范围分卷，保留全部章节对象、内容、选中位置和历史", () => {
  const b = fixture();
  const all = chapters(b).slice();
  const copy = structuredClone(all);
  assert.equal(workflow(b).limit, 2);
  const one = assignChapterRange(b, 1, 3, 1);
  assert.deepEqual(one.chapters, all.slice(0, 3));
  assert.deepEqual(b.volumes.at(-1).chapters, all.slice(3));
  assert.equal(b.volumes.at(-1).unassigned, true);
  const two = assignChapterRange(b, 4, 6, 2);
  assert.deepEqual(two.chapters, all.slice(3));
  assert.equal(
    b.volumes.some((v) => v.unassigned),
    false,
  );
  assert.deepEqual(chapters(b), copy);
  chapters(b).forEach((entry, i) => assert.equal(entry, all[i]));
  assert.equal(b.volume, two.id);
  assert.equal(b.chapter, all[4].id);
  assert.equal(workflow(b).limit, 2);
  for (const [i, v] of b.volumes.entries()) {
    v.title = `卷${i}`;
    v.summary = "走向";
  }
  assert.equal(workflow(b).limit, 4);
});

test("已有卷按新范围重划，未选中的原目标卷章节移至待分卷，章稿不丢失不重复", () => {
  const b = fixture();
  const original = chapters(b).slice();
  assignChapterRange(b, 1, 3, 1);
  assignChapterRange(b, 4, 6, 2);
  const first = b.volumes[0];
  const second = b.volumes[1];
  assignChapterRange(b, 2, 4, 1);
  assert.equal(b.volumes[0], first);
  assert.equal(b.volumes[1], second);
  assert.deepEqual(first.chapters, original.slice(1, 4));
  assert.deepEqual(second.chapters, original.slice(4));
  assert.deepEqual(b.volumes[2].chapters, [original[0]]);
  assert.equal(chapters(b).length, 6);
  assert.equal(new Set(chapters(b).map((c) => c.id)).size, 6);
});

test("非法范围不会修改书稿，可指定更后的卷号并补空卷", () => {
  const b = fixture();
  const before = structuredClone(b);
  for (const range of [
    [0, 1, 1],
    [3, 2, 1],
    [1, 9, 1],
    [1, 2, 0],
    [1, 2, 1.5],
  ])
    assert.throws(() => assignChapterRange(b, ...range));
  assert.deepEqual(b, before);
  const target = assignChapterRange(b, 1, 2, 3);
  assert.equal(assignedVolumes(b).indexOf(target), 2);
  assert.equal(b.volumes[0].chapters.length, 0);
  assert.equal(b.volumes[1].chapters.length, 0);
});

test("分卷 AI 不占用待分卷章节位置，备份恢复保留未分卷状态及审稿", () => {
  const b = fixture();
  const pending = b.volumes[0];
  const all = chapters(b).slice();
  applyVolumeOutlines(b, { start: 1, end: 1, length: 1000 }, [
    { title: "第一卷", summary: "字".repeat(1000) },
  ]);
  assert.equal(assignedVolumes(b).length, 1);
  assert.equal(b.volumes.at(-1), pending);
  assert.deepEqual(pending.chapters, all);
  const restored = restore(JSON.stringify({ format: "xincheng-2", book: b }));
  assert.equal(restored.volumes.at(-1).unassigned, true);
  assert.equal(restored.volumes.at(-1).chapters[0].review, "审稿1");
  assert.equal(workflow(restored).limit, 2);
});
