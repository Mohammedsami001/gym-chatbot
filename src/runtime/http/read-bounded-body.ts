export const MAX_WEBHOOK_BODY_BYTES = 512 * 1024; // 512KB UTF-8 byte ceiling

export type BoundedBodyReadResult =
  { ok: true; rawText: string; byteLength: number } | { ok: false; status: 413; error: string };

/**
 * Streams a request body while enforcing a strict UTF-8 byte ceiling before
 * buffering the payload into memory. Rejects oversized `Content-Length` headers
 * up front and cancels streaming immediately if actual transmitted bytes exceed `maxBytes`.
 */
export async function readBoundedUtf8Body(
  request: Request,
  maxBytes: number = MAX_WEBHOOK_BODY_BYTES
): Promise<BoundedBodyReadResult> {
  const contentLengthHeader = request.headers.get("content-length")?.trim();
  if (contentLengthHeader && /^\d+$/.test(contentLengthHeader)) {
    const declaredBytes = Number(contentLengthHeader);
    if (declaredBytes > maxBytes) {
      return { ok: false, status: 413, error: "Payload too large" };
    }
  }

  if (!request.body) {
    return { ok: true, rawText: "", byteLength: 0 };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413, error: "Payload too large" };
      }

      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore if stream is already closed or errored
    }
  }

  const rawText = chunks.length === 0 ? "" : Buffer.concat(chunks).toString("utf8");
  return { ok: true, rawText, byteLength: totalBytes };
}
