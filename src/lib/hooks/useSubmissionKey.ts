"use client";

import { useMemo, useRef } from "react";

function newKey(): string {
  // randomUUID only exists on https / localhost; the ERP is also opened over plain LAN http.
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

/**
 * One idempotency key per document the user means to create. Retrying the same
 * details (slow network, lost response) reuses the key, so the server returns
 * the document it already made. Changing the details, or `done()` after a
 * successful save, starts a new document with a new key.
 */
export function useSubmissionKey() {
  const current = useRef<{ key: string; details: string } | null>(null);
  return useMemo(
    () => ({
      keyFor(payload: unknown): string {
        const details = JSON.stringify(payload);
        if (current.current?.details !== details) current.current = { key: newKey(), details };
        return current.current!.key;
      },
      done() {
        current.current = null;
      },
    }),
    [],
  );
}
