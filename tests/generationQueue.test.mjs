import test from "node:test";
import assert from "node:assert/strict";
import { GenerationQueue } from "../src/generationJobs.ts";

function gate() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function idle(queue) {
  while (queue.hasPending()) await new Promise((done) => setImmediate(done));
}

test("生成任务按顺序运行，自动写入绑定位置并触发保存", async () => {
  const saved = [];
  const queue = new GenerationQueue(
    () => true,
    (id) => saved.push(id),
  );
  const first = gate();
  const book = { one: "原一", two: "原二" };
  const order = [];
  queue.add({
    title: "第一卷",
    field: "走向",
    bookId: "book",
    run: async (signal, progress, commit) => {
      order.push("start1");
      await first.promise;
      commit(() => {
        book.one = "新一";
      });
    },
  });
  queue.add({
    title: "第二卷",
    field: "走向",
    bookId: "book",
    run: async (signal, progress, commit) => {
      order.push("start2");
      assert.equal(book.one, "新一");
      commit(() => {
        book.two = "新二";
      });
    },
  });
  assert.deepEqual(order, ["start1"]);
  assert.equal(queue.tasks[1].status, "queued");
  assert.equal(queue.hasPending("book"), true);
  first.resolve();
  await idle(queue);
  assert.deepEqual(book, { one: "新一", two: "新二" });
  assert.deepEqual(saved, ["book", "book"]);
  assert.ok(queue.tasks.every((task) => task.status === "succeeded"));
});

test("取消排队任务和运行中的任务，迟到结果不能写入", async () => {
  const queue = new GenerationQueue();
  const first = gate();
  let written = 0;
  const one = queue.add({
    title: "一",
    field: "正文",
    run: async (signal, progress, commit) => {
      await first.promise;
      commit(() => {
        written++;
      });
    },
  });
  const two = queue.add({
    title: "二",
    field: "正文",
    run: async (signal, progress, commit) => {
      commit(() => {
        written++;
      });
    },
  });
  queue.cancel(two);
  queue.cancel(one);
  first.resolve();
  await new Promise((done) => setImmediate(done));
  assert.equal(written, 0);
  assert.ok(queue.tasks.every((task) => task.status === "cancelled"));
});

test("失败不会阻塞后续任务，重试会重新生成并自动写入", async () => {
  const queue = new GenerationQueue();
  let attempt = 0;
  const writes = [];
  const one = queue.add({
    title: "一",
    field: "正文",
    run: async (signal, progress, commit) => {
      if (!attempt++) throw Error("网络中断");
      commit(() => writes.push("一"));
    },
  });
  queue.add({
    title: "二",
    field: "正文",
    run: async (signal, progress, commit) => {
      commit(() => writes.push("二"));
    },
  });
  await idle(queue);
  assert.equal(queue.tasks[0].status, "failed");
  assert.deepEqual(writes, ["二"]);
  queue.retry(one);
  await idle(queue);
  assert.deepEqual(writes, ["二", "一"]);
  queue.clearFinished();
  assert.equal(queue.tasks.length, 0);
});

test("等待期间或请求期间删除目标时均不写入，其他任务继续", async () => {
  const first = gate();
  let exists = true;
  let written = 0;
  const queue = new GenerationQueue(() => exists);
  queue.add({
    title: "一",
    field: "走向",
    run: async (signal, progress, commit) => {
      await first.promise;
      commit(() => {
        written++;
      });
    },
  });
  queue.add({
    title: "二",
    field: "走向",
    run: async () => {
      written++;
    },
  });
  exists = false;
  first.resolve();
  await idle(queue);
  assert.equal(written, 0);
  assert.ok(queue.tasks.every((task) => task.status === "failed"));
});

test("每次提交前重新校验具体卷章是否存在", async () => {
  const queue = new GenerationQueue();
  const first = gate();
  let exists = true;
  let written = false;
  queue.add({
    title: "一",
    field: "走向",
    available: () => exists,
    run: async (signal, progress, commit) => {
      await first.promise;
      commit(() => {
        written = true;
      });
    },
  });
  exists = false;
  first.resolve();
  await idle(queue);
  assert.equal(written, false);
  assert.equal(queue.tasks[0].status, "failed");
});
