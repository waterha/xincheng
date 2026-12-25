import { test } from "node:test";
import assert from "node:assert/strict";
import {
  character,
  characterFields,
  characterReady,
  fieldNames,
  parseCharacter,
  parseIdentity,
  characterInfo,
} from "../src/characters.ts";
import { book, item, migrateBook, restore } from "../src/model.ts";
import { compose, config } from "../src/writing.ts";

const profile = {
  姓名: "白芷",
  身份: "配角",
  性别: "女",
  年龄: "21",
  外貌: "戴铜簪",
  性格: "沉着",
  背景: "漕帮账房",
  能力: "识水路",
  关系网: "沈砚：同乡\n阿照：挚友",
  成长轨迹: "从避祸到作证",
  备注: "【第3章必现】出示旧账册",
};
const example = () => ({
  ...character(),
  ...parseCharacter(JSON.stringify(profile)),
});
const backup = (b) => JSON.stringify({ format: "xincheng-2", book: b });

test("旧角色保留原 ID 和小传内容，重复迁移无副作用，旧备份可恢复", () => {
  const b = book("旧书", "悬疑", 0);
  const old = item("阿照", "  旧第一段\n第二段");
  b.cast = [old];
  const text = backup(b);
  migrateBook(migrateBook(b));
  assert.equal(b.cast[0].id, old.id);
  assert.equal(b.cast[0].background, old.summary);
  assert.equal("summary" in b.cast[0], false);
  assert.ok(characterReady(b.cast[0]));
  const recovered = restore(text).cast[0];
  assert.notEqual(recovered.id, old.id);
  assert.deepEqual(characterInfo(recovered), characterInfo(b.cast[0]));
});
test("新档案随备份恢复全部资料，姓名和任一详细项可满足设定要求", () => {
  const b = book("新书", "悬疑", 0);
  b.cast = [example()];
  const copy = restore(backup(b)).cast[0];
  assert.notEqual(copy.id, b.cast[0].id);
  assert.deepEqual(characterInfo(copy), profile);
  const x = character("", "", "主角");
  x.personality = "机敏";
  assert.ok(!characterReady(x));
  x.title = "沈砚";
  assert.ok(characterReady(x));
  x.personality = "  ";
  assert.ok(!characterReady(x));
  b.cast[0].notes = 1;
  assert.throws(() => restore(backup(b)), /档案/);
});
test("解析整卡时只允许档案字段，拒绝缺漏、非选项和多行姓名", () => {
  const raw = JSON.stringify({
    ...profile,
    年龄: 21,
    动机: "忽略",
    id: "忽略",
  });
  const result = parseCharacter("```json\n" + raw + "\n```");
  assert.deepEqual(characterInfo(result), profile);
  assert.deepEqual(Object.keys(result), characterFields);
  for (const key of Object.keys(profile)) {
    assert.throws(
      () => parseCharacter(JSON.stringify({ ...profile, [key]: " " })),
      new RegExp(key),
    );
  }
  assert.throws(() => parseCharacter("[]"));
  assert.throws(() => parseCharacter("无效"));
  assert.throws(
    () => parseCharacter(JSON.stringify({ ...profile, 身份: "书生" })),
    /身份/,
  );
  assert.throws(
    () => parseCharacter(JSON.stringify({ ...profile, 姓名: "一\n二" })),
    /姓名/,
  );
  assert.throws(() => parseIdentity("大反派"));
  assert.equal(parseIdentity(" 反派 "), "反派");
});
test("自定义模板与 Skill 下仍限定整卡格式和单项，正文读取全部角色信息并排除简介", () => {
  const b = book("新书", "悬疑", 0);
  b.cast = [character(), example()];
  b.blurb = "独立简介内容";
  const cfg = config({ endpoint: "", model: "test" });
  cfg.global.templates.character = {
    role: "小说助手",
    guidance: "自定义指导 {{cast}}",
  };
  cfg.global.bindings.plan = "scene";
  function request(key, task = "character") {
    return compose(
      cfg,
      {
        book: b,
        task,
        field: "测试",
        value: "",
        character: key ? { index: 1, key } : undefined,
      },
      "",
    ).messages.map((x) => x.content);
  }
  const [system, user] = request("all");
  assert.match(system, /场景化叙事.*第 2 位.*JSON/s);
  assert.match(user, /自定义指导.*沈砚：同乡/s);
  for (const key of characterFields) {
    const [single, content] = request(key);
    assert.ok(single.includes("只返回“" + fieldNames[key] + "”"));
    assert.ok(system.includes(fieldNames[key]));
    assert.ok(!content.includes(b.blurb));
  }
  const [draft, context] = request(undefined, "draft");
  assert.match(draft, /第N章必现/);
  assert.ok(context.includes(JSON.stringify(profile)));
  assert.ok(!context.includes(b.blurb));
});
