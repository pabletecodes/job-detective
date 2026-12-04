"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, queryKeys } from "@/lib/research-api-client";

/** The Profile page: one text box that saves the Profile every Research Run uses. */
export function ProfileForm() {
  const profile = useQuery({ queryKey: queryKeys.profile, queryFn: api.getProfile });
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-12">
      <Link href="/" className="text-sm text-muted-foreground hover:underline">
        ← Opportunities
      </Link>
      <h1 className="text-2xl font-semibold">Profile</h1>
      {profile.isPending ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : profile.isError ? (
        <p role="alert" className="text-red-800">
          {profile.error.message}
        </p>
      ) : (
        <ProfileEditor saved={profile.data ?? ""} />
      )}
    </main>
  );
}

function ProfileEditor({ saved }: { saved: string }) {
  const [text, setText] = useState(saved);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: () => api.saveProfile(text),
    onSuccess: (profile) => {
      setText(profile);
      queryClient.setQueryData(queryKeys.profile, profile);
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Label htmlFor="profile">What you&apos;re looking for, your experience and your red lines</Label>
      <Textarea id="profile" rows={18} required value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex items-center justify-end gap-3">
        {save.isError && (
          <span role="alert" className="text-sm text-red-800">
            {save.error.message}
          </span>
        )}
        {save.isSuccess && text === save.data && <span className="text-sm text-muted-foreground">Saved.</span>}
        <Button type="submit" disabled={save.isPending || text === saved}>
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
