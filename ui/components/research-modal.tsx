"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  api,
  atsNameFor,
  queryKeys,
  type ResearchForm,
  type StartAnswer,
  supportedAtsPhrase,
} from "@/lib/research-api-client";

export const emptyForm: ResearchForm = { url: "", pageText: "", extraContext: "" };

/**
 * The New opportunity modal. With `rerunOf`, it re-runs that Opportunity: the URL is fixed and a re-run always starts.
 * Otherwise it starts a Research Run of the URL, or opens the URL's Opportunity when it already has one.
 * Render it only while open; closing it calls `onClose`.
 */
export function ResearchModal({
  initial = emptyForm,
  rerunOf,
  onClose,
}: {
  initial?: ResearchForm;
  rerunOf?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(initial);
  const [profileNeeded, setProfileNeeded] = useState(false);
  const queryClient = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    // Guarded, as React's Strict Mode runs this twice in development.
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  const start = useMutation({
    mutationFn: async (): Promise<StartAnswer> => {
      const answer = await (rerunOf ? api.rerun(rerunOf, form) : api.startResearch(form));
      if (answer.outcome === "not-found") throw new Error("This Opportunity is gone.");
      return answer;
    },
    onSuccess: async (answer) => {
      switch (answer.outcome) {
        case "started":
          await queryClient.invalidateQueries({ queryKey: queryKeys.opportunities });
          onClose();
          return;
        case "exists":
          onClose();
          router.push(`/opportunities/${encodeURIComponent(answer.opportunity.id)}`);
          return;
        case "profile-needed":
        case "not-found":
          setProfileNeeded(answer.outcome === "profile-needed");
          return;
      }
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProfileNeeded(false);
    start.mutate();
  };
  const set = (field: keyof ResearchForm) => (event: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: event.target.value }));
  const atsName = atsNameFor(form.url.trim());
  const needsText = atsName === null;
  const pageTextHint = atsName
    ? `(optional: ${atsName} postings are read from ${atsName})`
    : form.url.trim()
      ? `(needed: this URL isn't on ${supportedAtsPhrase})`
      : `(needed unless the URL is on ${supportedAtsPhrase})`;

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      className="m-auto w-full max-w-2xl rounded-xl border bg-card p-0 text-foreground shadow-lg backdrop:bg-black/40"
    >
      <form onSubmit={submit} className="flex flex-col gap-5 p-6">
        <h2 className="text-xl font-semibold">{rerunOf ? "Re-run research" : "New opportunity"}</h2>

        <div className="flex flex-col gap-2">
          <Label htmlFor="research-url">Job Posting URL</Label>
          <Input
            id="research-url"
            type="url"
            required
            readOnly={Boolean(rerunOf)}
            value={form.url}
            onChange={set("url")}
            placeholder="https://…"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="research-page-text">
            The posting&apos;s text{" "}
            <span className="font-normal text-muted-foreground">
              {pageTextHint}
            </span>
          </Label>
          <Textarea
            id="research-page-text"
            required={needsText}
            rows={8}
            value={form.pageText}
            onChange={set("pageText")}
            placeholder="Paste the Job Posting's text."
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="research-extra-context">
            Extra Context <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id="research-extra-context"
            rows={4}
            value={form.extraContext}
            onChange={set("extraContext")}
            placeholder={`What's only visible when logged in, such as LinkedIn's "Meet the hiring team".`}
          />
        </div>

        {profileNeeded && (
          <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Write your Profile before starting a Research Run.{" "}
            <Link href="/profile" className="font-medium underline" onClick={onClose}>
              Go to the Profile page
            </Link>
          </p>
        )}
        {start.isError && (
          <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
            {start.error.message}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={start.isPending}>
            {start.isPending ? "Starting…" : "Start research"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
