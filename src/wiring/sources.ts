import type { Source } from "../core/source.js";
import { atsSourceFor } from "../core/sources/ats.js";
import { supportedAts } from "./ats.js";

// Every Source the engine knows, by id.
const atsSource = atsSourceFor(supportedAts);
const registry: Record<string, Source> = { [atsSource.id]: atsSource };

// The Sources in use, from a comma-separated list of ids such as `ats,companySite`; every Source when it is unset.
export function selectSources(setting: string | undefined): Source[] {
  const ids = (setting ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) return Object.values(registry);
  return ids.map((id) => {
    const source = registry[id];
    if (!source) throw new Error(`Unknown Source "${id}". Known Sources: ${Object.keys(registry).join(", ") || "none"}.`);
    return source;
  });
}
