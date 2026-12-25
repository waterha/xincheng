import { useState, useEffect, useRef } from "react";
import {
  Copy,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Trash2,
  ChevronRight,
  Plug,
} from "lucide-react";
import "./api.css";
import { uid } from "./model";
import {
  providers,
  protocols,
  apiUrl,
  usesExactUrl,
  outputLimit,
  reference,
  suggestions,
  completion,
  listModels,
  type Profile,
  type ModelInfo,
} from "./api";

export function profileLabel(p: Profile) {
  return p.name?.trim() || p.model || "未配置模型";
}
type Props = {
  profiles: Profile[];
  keys: Map<string, string>;
  selected: string;
  select: (id: string) => void;
  refresh: () => void;
  remove: (id: string) => void;
};

export function Models({
  profiles,
  keys,
  selected,
  select,
  refresh,
  remove,
}: Props) {
  const p = profiles.find((x) => x.id === selected) ?? profiles[0];
  function add(copy: boolean) {
    const id = uid();
    profiles.push(
      copy
        ? { ...p, id, name: profileLabel(p) + " 副本" }
        : { id, endpoint: "", model: "", protocol: "chat" },
    );
    if (copy && keys.get(p.id)) keys.set(id, keys.get(p.id)!);
    select(id);
    refresh();
  }
  return (
    <>
      <div className="row between wrap">
        <h3>API 设置</h3>
        <button className="link" onClick={() => add(false)}>
          <Plus />
          添加模型
        </button>
      </div>
      <div className="row apiSwitcher">
        <select
          className="grow"
          aria-label="当前模型"
          value={p.id}
          onChange={(e) => select(e.target.value)}
        >
          {profiles.map((item, i) => (
            <option key={item.id} value={item.id}>
              {i === 0 ? "默认" : "模型 " + (i + 1)} · {profileLabel(item)}
            </option>
          ))}
        </select>
        {p !== profiles[0] && (
          <button
            className="link"
            onClick={() => {
              profiles.splice(profiles.indexOf(p), 1);
              profiles.unshift(p);
              refresh();
            }}
          >
            设为默认
          </button>
        )}
        <button
          aria-label="复制模型"
          title="复制模型"
          className="icon"
          onClick={() => add(true)}
        >
          <Copy />
        </button>
        <button
          aria-label="删除模型"
          title="删除模型"
          className="icon danger"
          onClick={() => {
            if (!confirm("删除「" + profileLabel(p) + "」并解除关联的分工？"))
              return;
            if (profiles.length === 1)
              profiles.push({
                id: uid(),
                endpoint: "",
                model: "",
                protocol: "chat",
              });
            select(profiles.find((x) => x !== p)!.id);
            remove(p.id);
          }}
        >
          <Trash2 />
        </button>
      </div>
      <ModelForm key={p.id} profile={p} keys={keys} refresh={refresh} />
    </>
  );
}

const defaults = {
  temperature: undefined,
  context: undefined,
  maxTokens: undefined,
  capacity: undefined,
  reasoning: undefined,
};
const noCatalog = { catalogContext: undefined, catalogCapacity: undefined };
function ModelForm({
  profile: p,
  keys,
  refresh,
}: {
  profile: Profile;
  keys: Map<string, string>;
  refresh: () => void;
}) {
  const [visible, show] = useState(false);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [catalog, note] = useState("");
  const [auto, setAuto] = useState(false);
  const [loading, load] = useState(false);
  const [test, report] = useState<{ ok: boolean; text: string }>();
  const [testing, busy] = useState(false);
  const discovery = useRef<AbortController | null>(null);
  const connection = useRef<AbortController | null>(null);
  const key = keys.get(p.id) ?? "";
  const protocol = p.protocol ?? "chat";
  const exact = usesExactUrl(p);
  let target = "";
  try {
    target = apiUrl(p).href;
  } catch {
    /* The address may be incomplete while typing. */
  }
  function change(patch: Partial<Profile>) {
    connection.current?.abort();
    busy(false);
    report(undefined);
    Object.assign(p, patch);
    refresh();
  }
  function resetList() {
    discovery.current?.abort();
    load(false);
    note("");
    setModels([]);
    setAuto(false);
  }
  function resetService(patch: Partial<Profile>, clearKey: boolean) {
    resetList();
    if (clearKey) {
      keys.delete(p.id);
      show(false);
    }
    change({ ...noCatalog, ...patch });
  }
  function pick(model: string, items = models) {
    const meta = items.find((m) => m.id === model);
    change({
      model,
      catalogContext: meta?.context,
      catalogCapacity: meta?.capacity,
    });
  }
  async function discover() {
    discovery.current?.abort();
    const ctrl = (discovery.current = new AbortController());
    setAuto(false);
    load(true);
    note("");
    try {
      const items = await listModels(
        { ...p },
        key,
        AbortSignal.any([ctrl.signal, AbortSignal.timeout(20000)]),
      );
      if (ctrl.signal.aborted) return;
      setModels(items);
      const info = items.find((m) => m.id === p.model);
      if (info) {
        p.catalogContext = info.context;
        p.catalogCapacity = info.capacity;
        refresh();
      }
    } catch (e) {
      if (!ctrl.signal.aborted)
        note(
          (e as Error).name === "TimeoutError"
            ? "获取模型超时，可手动输入名称。"
            : (e as Error).message,
        );
    } finally {
      if (!ctrl.signal.aborted) load(false);
    }
  }
  useEffect(() => {
    if (!auto || !p.endpoint.trim()) return;
    const timer = setTimeout(discover, 600);
    return () => clearTimeout(timer);
  }, [auto, key, p.endpoint, protocol]);
  useEffect(
    () => () => {
      discovery.current?.abort();
      connection.current?.abort();
    },
    [],
  );
  async function runTest() {
    connection.current?.abort();
    const ctrl = (connection.current = new AbortController());
    const start = performance.now();
    busy(true);
    report(undefined);
    try {
      await completion(
        { ...p },
        key,
        [{ role: "user", content: "请只回复 OK。" }],
        AbortSignal.any([ctrl.signal, AbortSignal.timeout(120000)]),
      );
      if (!ctrl.signal.aborted)
        report({
          ok: true,
          text: "连接成功 · " + Math.round(performance.now() - start) + " ms",
        });
    } catch (e) {
      if (!ctrl.signal.aborted)
        report({
          ok: false,
          text:
            (e as Error).name === "TimeoutError"
              ? "连接超时，请检查服务是否可用。"
              : (e as Error).message,
        });
    } finally {
      if (!ctrl.signal.aborted) busy(false);
    }
  }
  const limit = outputLimit(p);
  const fallback = reference(p);
  const choices = models.length ? models : suggestions(p);
  const local = ["ollama", "lmstudio"].includes(p.provider ?? "");
  return (
    <div className="apiForm">
      <div className="two">
        <label>
          服务商
          <select
            value={p.provider ?? "custom"}
            onChange={(e) => {
              const provider = e.target.value;
              const { endpoint, protocol } = providers[provider];
              resetService(
                {
                  ...defaults,
                  provider,
                  protocol,
                  endpoint,
                  model: "",
                  exact: false,
                },
                true,
              );
              setAuto(provider === "ollama" || provider === "lmstudio");
            }}
          >
            {Object.entries(providers).map(([id, x]) => (
              <option key={id} value={id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          调用协议
          <select
            value={protocol}
            onChange={(e) =>
              resetService(
                {
                  protocol: e.target.value as Profile["protocol"],
                  exact: false,
                  reasoning: undefined,
                },
                false,
              )
            }
          >
            {Object.entries(protocols).map(([id, x]) => (
              <option key={id} value={id}>
                {x}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <div className="row between">
          <label htmlFor="api-url">{exact ? "完整请求地址" : "Base URL"}</label>
          {protocol !== "gemini" && (
            <button className="link" onClick={() => change({ exact: !exact })}>
              {exact ? "使用 Base URL" : "使用完整地址"}
            </button>
          )}
        </div>
        <input
          id="api-url"
          value={p.endpoint}
          placeholder={
            exact ? "https://…/v1/chat/completions" : "https://api.openai.com"
          }
          spellCheck={false}
          onChange={(e) =>
            resetService({ endpoint: e.target.value, protocol, exact }, true)
          }
        />
        {target && !exact && (
          <small className="apiTarget">请求地址　{target}</small>
        )}
      </div>
      <div>
        <div className="row between wrap">
          <label htmlFor="api-key">API Key</label>
          <small>仅本次使用，重启、刷新或修改地址后清空</small>
        </div>
        <div className="apiKey">
          <input
            id="api-key"
            autoComplete="off"
            spellCheck={false}
            type={visible ? "text" : "password"}
            value={key}
            placeholder={
              local ? "本地服务可留空" : "填写密钥后自动获取模型列表"
            }
            onChange={(e) => {
              resetList();
              keys.set(p.id, e.target.value);
              change({});
              setAuto(!!e.target.value.trim());
            }}
          />
          <button
            className="icon"
            aria-label={visible ? "隐藏密钥" : "显示密钥"}
            onClick={() => show(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        </div>
      </div>
      <div>
        <div className="row between">
          <label htmlFor="api-model">模型名称</label>
          <button
            className="link"
            disabled={!p.endpoint.trim() || loading}
            onClick={discover}
          >
            <RefreshCw />
            {loading ? "获取中…" : models.length ? "刷新列表" : "获取模型列表"}
          </button>
        </div>
        <div className="row">
          <input
            className="grow"
            id="api-model"
            value={p.model}
            placeholder="手动输入或从列表选择"
            spellCheck={false}
            list="model-ids"
            onChange={(e) => pick(e.target.value)}
          />
          <datalist id="model-ids">
            {choices.map((m) => (
              <option key={m.id} value={m.id} />
            ))}
          </datalist>
          {!!choices.length && (
            <select
              aria-label="可用模型"
              className="apiChoices"
              value=""
              onChange={(e) => pick(e.target.value)}
            >
              <option value="" disabled>
                {models.length ? "可用模型" : "内置参考"}（{choices.length}）
              </option>
              {choices.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
          )}
        </div>
        {catalog && (
          <small role="status">{catalog} 也可直接填写模型名称。</small>
        )}
      </div>
      <details className="apiAdvanced">
        <summary>
          <ChevronRight />
          高级设置{" "}
          <span className="muted">
            {limit
              ? (p.maxTokens || p.capacity ? "输出上限 " : "模型容量 ") +
                limit +
                " Tokens"
              : "别名、上下文与生成参数"}
          </span>
        </summary>
        <div className="two">
          <label>
            模型别名
            <input
              value={p.name ?? ""}
              placeholder="可选，便于分工时识别"
              onChange={(e) => change({ name: e.target.value })}
            />
          </label>
          {(["context", "temperature", "maxTokens", "capacity"] as const).map(
            (k) => {
              const live =
                k === "context"
                  ? p.catalogContext
                  : k === "capacity"
                    ? p.catalogCapacity
                    : undefined;
              const hint =
                live ??
                (k === "context" || k === "capacity"
                  ? fallback?.[k]
                  : undefined);
              return (
                <label key={k}>
                  {
                    {
                      context: "上下文窗口",
                      temperature: "温度",
                      maxTokens: "最大输出 Tokens",
                      capacity: "模型输出容量",
                    }[k]
                  }
                  <input
                    type="number"
                    min={k === "temperature" ? 0 : 1}
                    step={k === "temperature" ? 0.1 : 1}
                    max={
                      k === "temperature"
                        ? protocol === "anthropic"
                          ? 1
                          : 2
                        : undefined
                    }
                    value={p[k] ?? ""}
                    placeholder={
                      hint
                        ? hint + (live ? "（服务商）" : "（内置参考）")
                        : k === "temperature"
                          ? protocol === "anthropic"
                            ? "0 至 1"
                            : "0 至 2"
                          : "使用默认值"
                    }
                    onChange={(e) =>
                      change({
                        [k]:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  />
                </label>
              );
            },
          )}
          {(protocol === "chat" || protocol === "responses") && (
            <label>
              推理强度
              <select
                value={p.reasoning ?? ""}
                onChange={(e) =>
                  change({
                    reasoning: (e.target.value ||
                      undefined) as Profile["reasoning"],
                  })
                }
              >
                <option value="">服务商默认</option>
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
              </select>
            </label>
          )}
        </div>
        <small>
          输出取已知上限中的最小值。填写上下文窗口后会按输入长度估算剩余空间。仅在模型支持时调整温度和推理强度。
        </small>
        <button className="link" onClick={() => change(defaults)}>
          恢复默认参数
        </button>
      </details>
      <div className="row wrap">
        {testing ? (
          <button
            className="outline"
            onClick={() => {
              connection.current?.abort();
              busy(false);
            }}
          >
            取消测试
          </button>
        ) : (
          <button
            className="outline"
            disabled={!p.endpoint.trim() || !p.model.trim()}
            onClick={runTest}
          >
            <Plug />
            测试连接
          </button>
        )}
        {test ? (
          <span role="status" className={test.ok ? "apiSuccess" : "danger"}>
            {test.text}
          </span>
        ) : (
          <small>
            {testing
              ? "正在等待模型响应…"
              : "仅发送一条简短测试消息，可能产生费用。"}
          </small>
        )}
      </div>
    </div>
  );
}
