import { useContext, useState, type ReactNode } from "react";
import { Plus, Sparkles } from "lucide-react";
import { AskAI } from "./Assistant";
import {
  basicFields,
  character,
  characterReady,
  characterFields,
  describeCharacter,
  detailFields,
  fieldNames,
  hints,
  identities,
  requiredFields,
  type Character,
  type CharacterKey,
  type ProfileData,
} from "./characters";
import type { Book } from "./model";
import "./characters.css";
import { WritingEditor } from "./WritingEditor";

export function Characters({
  book,
  update,
  actions,
}: {
  book: Book;
  update: () => void;
  actions: (items: Character[], x: Character, i: number) => ReactNode;
}) {
  const ask = useContext(AskAI);
  const { cast } = book;
  const [selected, select] = useState(cast[0]?.id);
  const active = cast.find((x) => x.id === selected) ?? cast[0];
  const index = cast.indexOf(active);
  function add(data?: ProfileData) {
    const person = { ...character(), ...data };
    cast.push(person);
    select(person.id);
    update();
    requestAnimationFrame(() => document.getElementById(person.id)?.focus());
  }
  function generate(person?: Character) {
    ask({
      task: "character",
      book,
      field: person ? (person.title || "当前角色") + " · 完整档案" : "新角色",
      value: person ? describeCharacter(person) : "",
      character: { index: person ? index : -1, key: "all" },
      hasBlanks:
        !!person &&
        characterFields.some((k) => person[k].trim()) &&
        characterFields.some((k) => !person[k].trim()),
      applyProfile: (data, onlyEmpty) => {
        if (!person) return add(data);
        for (const key of characterFields)
          if (!onlyEmpty || !person[key].trim()) person[key] = data[key];
        update();
      },
    });
  }
  function editor(key: CharacterKey) {
    const name = fieldNames[key];
    const basic = basicFields.some((k) => k === key);
    const change = (value: string) => {
      active[key] = value;
      update();
    };
    const props = {
      id: key === "title" ? active.id : active.id + "-" + key,
      value: active[key],
      placeholder: hints[key],
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => change(e.target.value),
    };
    return (
      <div
        key={key}
        className={"personField " + (key === "background" ? "spanBoth" : "")}
      >
        <div className="row between">
          <label htmlFor={props.id}>
            {name}
            {!requiredFields.some((field) => field === key) && (
              <small>　选填</small>
            )}
          </label>
          {key === "relationships" && <small className="grow">每行一位</small>}
          {key === "notes" && <small className="grow">【第N章必现】</small>}
          <button
            className={"ai" + (basic ? " compactAI" : "")}
            title={"AI 辅助 · " + name}
            aria-label={"AI 辅助 · " + name}
            onClick={() =>
              ask({
                task: "character",
                book,
                field: (active.title || "当前角色") + " · " + name,
                value: active[key],
                short: basic ? 80 : undefined,
                character: { index, key },
                change,
              })
            }
          >
            <Sparkles />
            {!basic && "AI 辅助"}
          </button>
        </div>
        {key === "role" ? (
          <select {...props}>
            <option value="">选择身份</option>
            {identities.map((role) => (
              <option key={role}>{role}</option>
            ))}
          </select>
        ) : basic ? (
          <input {...props} maxLength={80} />
        ) : (
          <WritingEditor {...props} rows={3} aria-label={name} />
        )}
      </div>
    );
  }
  return (
    <div className="panel people">
      <div className="row between wrap">
        <h3>角色档案 · {cast.length}</h3>
        <div className="row wrap">
          <button className="ai" onClick={() => generate()}>
            <Sparkles />
            AI 生成角色
          </button>
          <button className="outline" onClick={() => add()}>
            <Plus />
            添加角色
          </button>
        </div>
      </div>
      {active && (
        <>
          <div className="personTabs" role="group" aria-label="切换角色">
            {cast.map((x, i) => (
              <button
                key={x.id}
                aria-pressed={active === x}
                onClick={() => select(x.id)}
              >
                {x.title || "角色 " + (i + 1)}
                {x.role && <small>{x.role}</small>}
                {!characterReady(x) && (
                  <span title="资料待补全" aria-label="资料待补全" />
                )}
              </button>
            ))}
          </div>
          <div className="block personCard" key={active.id}>
            <div className="row between wrap">
              <button className="ai" onClick={() => generate(active)}>
                <Sparkles />
                AI 生成完整档案
              </button>
              {actions(cast, active, index)}
            </div>
            <div className="personGrid basicFields">
              {basicFields.map(editor)}
            </div>
            <div className="personGrid">{detailFields.map(editor)}</div>
          </div>
        </>
      )}
    </div>
  );
}
