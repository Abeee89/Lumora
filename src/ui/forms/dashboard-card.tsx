"use client";

import type { ReactNode } from "react";

import type { ApiFailure } from "../api-client";
import { Button, ErrorPanel } from "../control";
import { failureBody } from "./feedback";

/** A-2: every card is a `section` with an h2 (PAGE-SPECIFICATIONS A-2 accessibility). */
export function DashboardCard({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex h-full flex-col gap-3 rounded-card border border-line bg-surface p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="text-base font-semibold text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * A-2 ERR-SECTION: one card's failure never blanks the page, and the retry re-reads only
 * that card's endpoint, so the other cards keep the data they already had.
 */
export function CardError({
  title,
  failure,
  onRetry,
}: {
  title: string;
  failure: ApiFailure;
  onRetry: () => void;
}) {
  return (
    <ErrorPanel
      title={title}
      body={failureBody(failure)}
      requestId={failure.requestId}
      action={
        <Button variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      }
    />
  );
}

/**
 * A read that failed during the server render has no failure envelope to show, so the card
 * states the fact in A-2's words and offers the same retry as a failed refresh.
 */
export function CardUnavailable({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div className="space-y-2" role="status">
      <p className="text-sm font-semibold text-ink">{title}</p>
      <p className="text-sm text-ink-2">The figures are temporarily unavailable.</p>
      <Button variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}