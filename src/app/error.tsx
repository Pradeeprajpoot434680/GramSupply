"use client";
import { Button } from "@/components/ui/button";
export default function ErrorBoundary({ reset }: { reset: () => void }) {
  return (
    <section className="wrap section" role="alert">
      <h1>Something went wrong</h1>
      <p>Try loading this page again.</p>
      <Button onClick={reset}>Try again</Button>
    </section>
  );
}
