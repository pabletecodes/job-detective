import { searchHealth } from "@/service/search-health";
import { respond } from "../respond";

// Whether web search is reachable, and if not, why.
export function GET(): Promise<Response> {
  return respond(async ({ env }) => Response.json(await searchHealth(env)));
}
