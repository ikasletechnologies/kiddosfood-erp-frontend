"use client";

import { useMemo, useRef } from "react";
import { safeRandomUUID } from "@/lib/uuid";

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
        if (current.current?.details !== details) current.current = { key: safeRandomUUID(), details };
        return current.current!.key;
      },
      done() {
        current.current = null;
      },
    }),
    [],
  );
}
