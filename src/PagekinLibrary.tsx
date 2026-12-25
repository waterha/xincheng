import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { pagekin, type Pair } from "./pagekin";
import {
  stages,
  stageIds,
  type Scope,
  type Skill,
  type Stage,
} from "./writing";
import { uid } from "./model";

type Props = {
  scope: Scope;
  global: Scope;
  copy: (skill: Skill) => void;
  refresh: () => void;
};

function SkillCard({
  pair,
  scope,
  global,
  copy,
  refresh,
}: Props & { pair: Pair }) {
  const [language, select] = useState<keyof Pair>("zh");
  const [stage, choose] = useState<Stage>(pair.zh.stage);
  const skill = pair[language];
  const current = (id: Stage) => scope.bindings[id] ?? global.bindings[id];
  const used = stageIds.filter((id) =>
    [pair.zh.id, pair.en.id].includes(current(id) ?? ""),
  );
  const bound = current(stage) === skill.id;
  return (
    <details className="packCard">
      <summary>
        <strong>{pair.zh.name}</strong>
        <small>
          {used.length
            ? "已绑定 · " + used.map((id) => stages[id]).join("、")
            : "推荐 · " + stages[pair.zh.stage]}
        </small>
      </summary>
      <div className="row between wrap">
        <div className="segmented">
          {(["zh", "en"] as const).map((key) => (
            <button
              key={key}
              className={language === key ? "active" : ""}
              onClick={() => select(key)}
            >
              {key === "zh" ? "中文" : "English"}
            </button>
          ))}
        </div>
        <button
          className="link"
          onClick={() =>
            copy({
              id: uid(),
              name: skill.name + " 副本",
              content: skill.content,
            })
          }
        >
          <Copy />
          复制为自定义
        </button>
      </div>
      <p>{skill.description}</p>
      <div className="pre">{skill.content}</div>
      <div className="row">
        <select
          aria-label={pair.zh.name + "绑定阶段"}
          value={stage}
          onChange={(e) => choose(e.target.value as Stage)}
        >
          {stageIds.map((id) => (
            <option key={id} value={id}>
              {stages[id]}
              {id === pair.zh.stage ? " · 推荐" : ""}
            </option>
          ))}
        </select>
        <button
          className="outline"
          disabled={bound}
          onClick={() => {
            scope.bindings[stage] = skill.id;
            refresh();
          }}
        >
          {bound ? (
            <>
              <Check />
              已绑定
            </>
          ) : current(stage) ? (
            "替换绑定"
          ) : (
            "绑定此阶段"
          )}
        </button>
      </div>
    </details>
  );
}
export function PagekinLibrary(props: Props) {
  return (
    <div className="pagekinLibrary">
      <div className="row between wrap">
        <h3>Pagekin · {pagekin.length} 个写作 Skill</h3>
        <small>
          <a href="./pagekin/NOTICE.md" target="_blank" rel="noreferrer">
            来源
          </a>{" "}
          ·{" "}
          <a href="./pagekin/LICENSE.txt" target="_blank" rel="noreferrer">
            GPL-3.0
          </a>
        </small>
      </div>
      {!pagekin.length ? (
        <p className="danger">Pagekin 规则包未加载，请刷新重试。</p>
      ) : (
        <p className="muted">
          展开查看中英文规则，选择阶段后绑定。点击「保存设置」生效。
        </p>
      )}
      {pagekin.map((pair) => (
        <SkillCard key={pair.zh.id} {...props} pair={pair} />
      ))}
    </div>
  );
}
