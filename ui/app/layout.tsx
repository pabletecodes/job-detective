import type { Metadata } from "next";
import type { ReactNode } from "react";
import { QueryProvider } from "./query-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Job Detective",
  description: "Start, list and re-run Research Runs.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background text-foreground antialiased">
        <QueryProvider>
          <main className="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-12">{children}</main>
        </QueryProvider>
      </body>
    </html>
  );
}
