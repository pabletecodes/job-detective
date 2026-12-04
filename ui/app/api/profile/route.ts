import { z } from "zod";
import { Profile } from "../../../../src/core/contract.js";
import { readProfile, saveProfile } from "@/service/data-directory";
import { bodyOf, respond } from "../respond";

// The Profile every Research Run uses; `null` when the job seeker hasn't written one yet.
export function GET(): Promise<Response> {
  return respond(async ({ dataDir }) => Response.json({ profile: await readProfile(dataDir) }));
}

const ProfileBody = z.object({ profile: Profile });

export function PUT(request: Request): Promise<Response> {
  return respond(async ({ dataDir }) => {
    const { profile } = await bodyOf(request, ProfileBody);
    return Response.json({ profile: await saveProfile(dataDir, profile) });
  });
}
