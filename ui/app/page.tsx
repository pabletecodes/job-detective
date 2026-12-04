import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Opportunities</h1>
        <Button disabled>New research</Button>
      </div>
      <p className="mt-6 text-muted-foreground">No Opportunities yet.</p>
    </main>
  );
}
