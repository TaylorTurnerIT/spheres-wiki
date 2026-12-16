export interface ScrapeProofConfig {
  id: string;
  type: "email" | "discord";
  payload: string;
  label?: string;
  className?: string;
  reveal: boolean;
}

function xorKey(uid: string): number {
  let key = 0x42;
  for (let i = 0; i < uid.length; i++) {
    key = (key ^ uid.charCodeAt(i)) & 0xff;
  }
  return key;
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

/**
 * Serialize ScrapeProof config for safe embedding inside `<script type="application/json">`.
 * Escapes `<` as `\u003c` to prevent `</script>` tag breakout (matching `serializeBreadcrumbJsonLd`).
 */
export function serializeScrapeProofConfig(config: ScrapeProofConfig): string {
  return JSON.stringify(config).replace(/</g, "\\u003c");
}
