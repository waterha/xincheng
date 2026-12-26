import type { Library } from "./model.ts";
import { config, sessionKeys, type AIConfig } from "./writing.ts";
import { setNetworkProxy } from "./api.ts";

// API edits are live settings. Skill and prompt drafts retain their own save flow.
export function persistApiSettings(
  lib: Library,
  draft: AIConfig,
  keys: Map<string, string>,
) {
  const current = structuredClone(config(lib));
  current.profiles = structuredClone(draft.profiles);
  current.proxy = structuredClone(draft.proxy);
  sessionKeys.clear();
  for (const profile of current.profiles) {
    profile.apiKey = keys.get(profile.id)?.trim() ?? "";
    sessionKeys.set(profile.id, profile.apiKey);
  }
  const ids = new Set(current.profiles.map((profile) => profile.id));
  for (const scope of [current.global, ...Object.values(current.books)])
    for (const [stage, id] of Object.entries(scope.routes))
      if (id && !ids.has(id)) Reflect.deleteProperty(scope.routes, stage);
  lib.ai = current;
  lib.endpoint = current.profiles[0]?.endpoint ?? "";
  lib.model = current.profiles[0]?.model ?? "";
  setNetworkProxy(current.proxy);
  // Keep the dialog and its saved baseline in the same representation.
  for (const profile of draft.profiles)
    profile.apiKey = keys.get(profile.id)?.trim() ?? "";
}
