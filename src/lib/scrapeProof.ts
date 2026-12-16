export interface ScrapeProofConfig {
  id: string;
  type: "email" | "discord";
  payload: string;
  copyButtonId?: string;
  statusId?: string;
}

function xorKey(uid: string): number {
  let key = 0x42;
  for (let i = 0; i < uid.length; i++) {
    key = (key ^ uid.charCodeAt(i)) & 0xff;
  }
  return key;
}

/** Deterministic element id derived from props so static builds stay stable across runs. */
export function buildDeterministicScrapeProofId(
  type: "email" | "discord",
  value: string,
): string {
  let hash = 0x811c9dc5;
  const input = `${type}:${value}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `sp-${type}-${hash.toString(36)}`;
}

/** XOR-obfuscate a contact value using the element id as key and base64-encode it. */
export function encodeScrapeProofPayload(uid: string, value: string): string {
  const key = xorKey(uid);
  let binary = "";
  for (let i = 0; i < value.length; i++) {
    binary += String.fromCharCode(value.charCodeAt(i) ^ key);
  }
  return btoa(binary);
}

/** Reverse `encodeScrapeProofPayload` in the browser. */
export function decodeScrapeProofPayload(uid: string, payload: string): string {
  const key = xorKey(uid);
  const decoded = atob(payload);
  let out = "";
  for (let i = 0; i < decoded.length; i++) {
    out += String.fromCharCode(decoded.charCodeAt(i) ^ key);
  }
  return out;
}

/** Human-readable JavaScript-off hint that never emits a raw `@` email address or invite code. */
export function formatNoScriptHint(
  type: "email" | "discord",
  value: string,
): string {
  if (type === "email") {
    return value.replaceAll("@", " [at] ").replaceAll(".", " [dot] ");
  }
  return "Enable JavaScript to open this invite link.";
}

/**
 * Serialize ScrapeProof config for safe embedding inside `<script type="application/json">`.
 * Escapes `<` as `\u003c` to prevent `</script>` tag breakout (matching `serializeBreadcrumbJsonLd`).
 */
export function serializeScrapeProofConfig(config: ScrapeProofConfig): string {
  return JSON.stringify(config).replace(/</g, "\\u003c");
}
