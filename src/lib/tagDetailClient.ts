/**
 * Tag detail tail renderer. Tag detail pages server-render the first
 * TAG_DETAIL_SSR_CAP rows; the remaining rows live in tags/<tag>/data.json
 * and are appended one bounded chunk per sentinel intersection, keeping both
 * the transferred HTML and the rendered DOM bounded.
 */
import {
  isEntryVisibleForPreferences,
  type PreferenceMap,
  readPreferences,
} from "@/lib/contentPreferences";
import { url } from "@/lib/url";

const CHUNK = 250;
const STATUS_DONE = "done";
const STATUS_ERROR = "error";
const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

type TagTailRow = {
  g: number;
  n: string;
  u: string;
  s: string;
  sys: string;
  b?: string[];
  pr?: string;
};

type TagTailPayload = {
  groups: string[];
  labels?: Record<string, string>;
  total: number;
  tail: TagTailRow[];
};

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function badgeHtml(tagId: string, labels: Record<string, string>): string {
  const label = labels[tagId] ?? tagId;
  return `<a href="${escapeHtml(url(`/tags/${tagId}/`))}" class="tag-wrapper talent-tag" data-tag="${escapeHtml(tagId)}">${escapeHtml(label)}</a>`;
}

function rowHtml(row: TagTailRow, labels: Record<string, string>): string {
  const badges = (row.b ?? [])
    .map((id: string) => badgeHtml(id, labels))
    .join("");
  const provAttr = row.pr ? ` data-provenance="${escapeHtml(row.pr)}"` : "";
  return (
    `<div class="tag-entry-row" data-system="${escapeHtml(row.sys)}"${provAttr}>` +
    `<a href="${escapeHtml(url(row.u))}" class="tag-entry-name">${escapeHtml(row.n)}</a>` +
    badges +
    `<span class="tag-entry-sphere">${escapeHtml(row.s)}</span>` +
    `</div>`
  );
}

function applyTagRowPreferences(prefs: PreferenceMap): number {
  let visible = 0;
  document.querySelectorAll<HTMLElement>(".tag-entry-row").forEach((row) => {
    const allowed = isEntryVisibleForPreferences(
      row.dataset.system,
      row.dataset.provenance,
      prefs,
    );
    row.hidden = !allowed;
    if (allowed) visible += 1;
  });
  document.querySelectorAll<HTMLElement>(".section-group").forEach((group) => {
    const rows = Array.from(
      group.querySelectorAll<HTMLElement>(".tag-entry-row"),
    );
    if (rows.length === 0) return;
    group.hidden = !rows.some((row) => !row.hidden);
  });
  return visible;
}

function isValidTailPayload(value: unknown): value is TagTailPayload {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<TagTailPayload>;
  return (
    Array.isArray(candidate.groups) &&
    Array.isArray(candidate.tail) &&
    typeof candidate.total === "number"
  );
}

let cleanupActiveTail = () => {};

function cleanupTagDetailTail(): void {
  cleanupActiveTail();
  cleanupActiveTail = () => {};
}

// fallow-ignore-next-line complexity
export function initTagDetailTail(): void {
  cleanupTagDetailTail();
  const prefs = readPreferences();
  applyTagRowPreferences(prefs);

  const status = document.querySelector<HTMLElement>("[data-tag-tail-status]");
  if (!status || status.dataset.state === STATUS_DONE) return;

  const tagId = status.dataset.tagId;
  if (!tagId) return;
  const lists = document.querySelectorAll<HTMLElement>(".tag-entry-list");

  let data: TagTailPayload | null = null;
  let cursor = 0;
  let loading = false;
  const controller = new AbortController();
  let observer: IntersectionObserver | null = null;

  // fallow-ignore-next-line complexity
  const renderChunk = (): boolean => {
    if (!data || cursor >= data.tail.length) return false;
    const chunk = data.tail.slice(cursor, cursor + CHUNK);
    cursor += chunk.length;
    const frags: DocumentFragment[] = data.groups.map(() =>
      document.createDocumentFragment(),
    );
    for (const row of chunk) {
      const frag = frags[row.g];
      if (!frag) continue;
      const tpl = document.createElement("template");
      tpl.innerHTML = rowHtml(row, data.labels ?? {}).trim();
      frag.appendChild(tpl.content);
    }
    frags.forEach((frag, g) => {
      const list = lists[g];
      if (frag && list) list.appendChild(frag);
    });
    const visible = applyTagRowPreferences(prefs);
    const shown = Math.min(cursor + 300, data.total);
    status.dataset.state = "partial";
    status.textContent =
      visible < shown
        ? `Showing ${visible} visible entries (${shown} of ${data.total} loaded)`
        : `Showing ${shown} of ${data.total} entries`;
    return cursor < data.tail.length;
  };

  const finish = () => {
    if (!data) return;
    const visible = applyTagRowPreferences(prefs);
    status.textContent = `${visible} ${visible === 1 ? "entry" : "entries"}`;
    status.dataset.state = STATUS_DONE;
    observer?.disconnect();
    observer = null;
  };

  const showError = () => {
    status.dataset.state = STATUS_ERROR;
    status.textContent =
      "Could not load remaining entries. Click or scroll to retry.";
  };

  const load = async (): Promise<boolean> => {
    const res = await fetch(url(`/tags/${tagId}/data.json`), {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Tag tail request failed: ${res.status}`);
    }
    const parsed: unknown = await res.json();
    if (!isValidTailPayload(parsed)) {
      throw new Error("Invalid tag tail payload");
    }
    data = parsed;
    return true;
  };

  const advance = async (): Promise<void> => {
    if (controller.signal.aborted || loading) return;
    if (!data) {
      loading = true;
      try {
        await load();
      } catch {
        if (!controller.signal.aborted) showError();
        return;
      } finally {
        loading = false;
      }
    }
    if (controller.signal.aborted || !data) return;
    const more = renderChunk();
    if (!more) finish();
  };

  status.addEventListener(
    "click",
    () => {
      if (status.dataset.state === STATUS_ERROR) void advance();
    },
    { signal: controller.signal },
  );

  if (!("IntersectionObserver" in window)) {
    status.textContent = `${status.textContent} (enable JavaScript to view the full list)`;
    return;
  }

  observer = new IntersectionObserver(
    (entries) => {
      if (controller.signal.aborted) return;
      if (entries.some((e) => e.isIntersecting)) {
        void advance();
      }
    },
    { rootMargin: "800px" },
  );
  observer.observe(status);
  cleanupActiveTail = () => {
    controller.abort();
    observer?.disconnect();
    observer = null;
  };
}

document.addEventListener("astro:before-swap", cleanupTagDetailTail);
