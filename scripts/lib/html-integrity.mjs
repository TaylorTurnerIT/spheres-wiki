const MAIN_RE = /<main\b[^>]*>([\s\S]*?)<\/main>/;
const TEMPLATE_RE = /<template\b[^>]*>[\s\S]*?<\/template>/g;
const SCRIPT_STYLE_RE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
const ID_ATTR_RE = /(?<![a-zA-Z0-9_-])id="([^"]+)"/g;
const TABLE_RE = /<table\b[^>]*>[\s\S]*?<\/table>/g;
const ROW_RE = /<tr\b[^>]*>([\s\S]*?)<\/tr>/g;
const CELL_RE = /<t[hd]\b/g;
const BALANCED_TAG_CHECKS = [
  { tagName: "details", re: /<(\/?)details(?=[\s/>])[^>]*>/gi },
  { tagName: "summary", re: /<(\/?)summary(?=[\s/>])[^>]*>/gi },
];

function extractMainWithoutTemplates(html) {
  const match = MAIN_RE.exec(html);
  if (!match) return null;
  return match[1].replace(TEMPLATE_RE, "").replace(SCRIPT_STYLE_RE, "");
}

function findDuplicateMainIds(mainHtml) {
  const seen = new Set();
  const duplicates = [];
  for (const match of mainHtml.matchAll(ID_ATTR_RE)) {
    const id = match[1];
    if (seen.has(id) && !duplicates.includes(id)) {
      duplicates.push(id);
    }
    seen.add(id);
  }
  return duplicates;
}

function checkTableRows(tableHtml) {
  if (tableHtml.includes("colspan") || tableHtml.includes("rowspan")) {
    return [];
  }
  const rows = [...tableHtml.matchAll(ROW_RE)];
  if (rows.length < 2) return [];

  const headerCells = (rows[0][1].match(CELL_RE) ?? []).length;
  const issues = [];
  for (let i = 1; i < rows.length; i += 1) {
    const rowCells = (rows[i][1].match(CELL_RE) ?? []).length;
    if (rowCells !== headerCells) {
      issues.push({ row: i + 1, expected: headerCells, actual: rowCells });
    }
  }
  return issues;
}

function findMismatchedTables(mainHtml) {
  const issues = [];
  for (const match of mainHtml.matchAll(TABLE_RE)) {
    issues.push(...checkTableRows(match[0]));
  }
  return issues;
}

function checkBalancedTag(mainHtml, tagName, tagRe, relPath, errors) {
  let depth = 0;
  let openCount = 0;
  let closeCount = 0;
  let strayClosing = false;

  for (const match of mainHtml.matchAll(tagRe)) {
    if (match[1] === "/") {
      closeCount += 1;
      if (depth === 0) {
        strayClosing = true;
      } else {
        depth -= 1;
      }
    } else {
      openCount += 1;
      depth += 1;
    }
  }

  if (strayClosing || openCount !== closeCount) {
    errors.push(
      `${relPath}: unbalanced <${tagName}> tags inside <main> (open=${openCount}, close=${closeCount})`,
    );
  }
}

/** Check rendered `<main>` HTML for duplicate IDs, table column mismatches, balanced `<details>`/`<summary>`, and `&amp;amp;`. */
export function checkHtmlIntegrity(html, relPath) {
  const mainHtml = extractMainWithoutTemplates(html);
  if (!mainHtml) return [];

  const errors = [];
  for (const dupId of findDuplicateMainIds(mainHtml)) {
    errors.push(`${relPath}: duplicate <main> id="${dupId}"`);
  }
  for (const issue of findMismatchedTables(mainHtml)) {
    errors.push(
      `${relPath}: table row ${issue.row} has ${issue.actual} cells (expected ${issue.expected})`,
    );
  }
  if (mainHtml.includes("&amp;amp;")) {
    errors.push(`${relPath}: double-escaped &amp;amp; entity inside <main>`);
  }
  for (const { tagName, re } of BALANCED_TAG_CHECKS) {
    checkBalancedTag(mainHtml, tagName, re, relPath, errors);
  }
  return errors;
}
