/**
 * Awaits one of several independent page requests. A failure never rejects:
 * its label is added to `failed` and the request resolves to `{ data: fallback }`,
 * so the other sources still render and the page can name what is missing
 * instead of showing the gap as "nothing here".
 */
export async function trackLoad(
  failed: string[],
  label: string,
  request: Promise<any>,
  fallback: any = [],
): Promise<{ data: any }> {
  try {
    return (await request) ?? { data: fallback };
  } catch (e: any) {
    failed.push(e?.response?.status === 403 ? `${label} (no permission)` : label);
    return { data: fallback };
  }
}

/** True when a source recorded by `trackLoad` under `label` did not load. */
export const loadFailed = (failed: string[], label: string) =>
  failed.some((f) => f === label || f === `${label} (no permission)`);
