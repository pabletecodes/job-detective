import type { Source } from "../core/source.js";

// Every Source the engine knows, by id. Empty until the first Source lands.
const registry: Record<string, Source> = {};

// The Sources in use, from a comma-separated list of ids such as `ats,companySite`.
export function selectSources(setting: string | undefined): Source[] {
  const ids = (setting ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  return ids.map((id) => {
    const source = registry[id];
    if (!source) throw new Error(`Unknown Source "${id}". Known Sources: ${Object.keys(registry).join(", ") || "none"}.`);
    return source;
  });
}
