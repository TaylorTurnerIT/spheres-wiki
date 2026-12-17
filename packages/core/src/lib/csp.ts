import { createHash } from "node:crypto";

/** Serialize a value into inline script/JSON source with `<` escaped against `</script>` breakout. */
export function serializeInlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** Compute the CSP `'sha256-...'` source expression for an exact inline script body. */
export function sha256CspHash(scriptContent: string): string {
  const digest = createHash("sha256")
    .update(scriptContent, "utf8")
    .digest("base64");
  return `'sha256-${digest}'`;
}

/**
 * Build the `<meta http-equiv="Content-Security-Policy">` directive list (#273).
 *
 * Production builds forbid `'unsafe-inline'` in `script-src`, allowing only
 * same-origin bundled scripts, `'wasm-unsafe-eval'` (for Pagefind WASM), and
 * the exact SHA-256 hash(es) of intentional inline bootstrap scripts.
 *
 * Note: `frame-ancestors` and `report-uri` are omitted because browsers ignore
 * them inside `<meta>` CSP tags and emit console warnings.
 */
export function buildContentSecurityPolicy(
  inlineScripts: readonly string[],
  options: { isDev?: boolean } = {},
): string {
  const scriptSources = options.isDev
    ? ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'"]
    : ["'self'", "'wasm-unsafe-eval'", ...inlineScripts.map(sha256CspHash)];
  const connectSrc = options.isDev
    ? "connect-src 'self' ws:"
    : "connect-src 'self'";

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    connectSrc,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
