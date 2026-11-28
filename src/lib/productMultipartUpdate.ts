/**
 * Save scalar product fields through the MULTIPART update, and wait for it.
 *
 * ── Why not the JSON PATCH every other one-field save uses ──────────────────
 *
 * `PATCH /users/me/products/:id` forwards a fixed list of fields to the
 * service and silently drops everything else, answering 200. `viewability`
 * and `accessibility` are not on that list, so a save of who can see or buy a
 * product through it reports success and writes nothing. The multipart
 * `PUT /users/me/products/:id/comprehensive` forwards both, plus `listed`
 * (backend ProductService.processUpdateJob), which is why the member access
 * modal saves here. It is the same route EditProductDrawer and the media
 * modal use.
 *
 * ── It is a job ─────────────────────────────────────────────────────────────
 *
 * The comprehensive update answers with a job id and does the work after the
 * response, so the write has not happened when the PUT returns. This polls the
 * job until it says completed (resolve) or failed (throw), the same loop the
 * media modal runs. Closing a modal on the PUT alone would re-read the product
 * before the change landed and show the old value, which reads as a failed
 * save.
 *
 * Errors carry the server's message, or an EMPTY one when it gave none, so the
 * caller can fall back to its own translated sentence instead of an English
 * string from here.
 */
export interface MultipartUpdateOptions {
  apiBaseUrl: string;
  authHeaders: () => Record<string, string>;
  productId: string;
  /** Scalar fields; booleans go as "true" / "false", undefined is left out. */
  fields: Record<string, string | boolean | null | undefined>;
  /** Wait before each status read after the first. Default 1500ms. */
  pollMs?: number;
  /** Give up after this many status reads. Default 60. */
  maxPolls?: number;
}

export async function updateProductMultipart({
  apiBaseUrl,
  authHeaders,
  productId,
  fields,
  pollMs = 1500,
  maxPolls = 60,
}: MultipartUpdateOptions): Promise<void> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    form.append(key, String(value));
  }

  // No Content-Type: the browser sets the multipart boundary itself.
  const res = await fetch(`${apiBaseUrl}/api/users/me/products/${productId}/comprehensive`, {
    method: "PUT",
    headers: authHeaders(),
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err?.error === "string" ? err.error : "");
  }
  const { jobId } = await res.json();
  if (!jobId) return;

  for (let i = 0; i < maxPolls; i++) {
    // A short first wait: a few scalar fields usually finish at once.
    await new Promise((r) => setTimeout(r, i === 0 ? Math.min(300, pollMs) : pollMs));
    const statusRes = await fetch(`${apiBaseUrl}/api/users/me/products/update/status/${jobId}`, {
      headers: authHeaders(),
    });
    if (!statusRes.ok) continue;
    const status = await statusRes.json();
    if (status?.status === "completed") return;
    if (status?.status === "failed") throw new Error(typeof status.error === "string" ? status.error : "");
  }
  throw new Error("");
}
