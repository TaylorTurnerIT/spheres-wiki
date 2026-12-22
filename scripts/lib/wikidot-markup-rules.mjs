/**
 * Wikidot / legacy converter body-markup guardrails shared by
 * `wiki.verify.config.mjs`, `scripts/validate.mjs`, and
 * `scripts/converter/core/pipeline.mjs`.
 */
export const BODY_MARKUP_RULES = [
  {
    name: "Body setext heading",
    re: /^[^\r\n]*\S[^\r\n]*\r?\n[ \t]*(?:---|===)[ \t]*$/m,
    hint: "insert a blank line before --- or === if <hr> is intended",
  },
  {
    name: "Wikidot table delimiter",
    re: /\|\|~/,
    hint: "convert Wikidot ||~ table markup to a Markdown GFM table",
  },
  {
    name: "Raw Wikidot pipe table",
    re: /^\s*\|\|/m,
    hint: "convert raw Wikidot || pipe table rows to a Markdown GFM table",
  },
  {
    name: "Split GFM table fragment",
    re: /\|\s*\r?\n(?:\s*\r?\n)+\s*\|/,
    hint: "merge continuation rows into the preceding Markdown table",
  },
  {
    name: "Wikidot italic markup",
    re: /(?:^|[^:/a-zA-Z0-9])\/\/[^\s/][^/\n]+\/\//,
    hint: "replace //text// with Markdown *text*",
  },
  {
    name: "Wikidot superscript markup",
    re: /\^\^[^\s^][^\n^]*\^\^/,
    hint: "replace ^^text^^ with <sup>text</sup>",
  },
  {
    name: "Wikidot bracket link",
    re: /\[\[\[[^\]]+\]\]\]/,
    hint: "replace [[[...]]] with a Markdown link or plain text",
  },
  {
    name: "Wikidot underline markup",
    re: /__[^_\n]{2,80}__/,
    hint: "replace __text__ with standard Markdown emphasis",
  },
  {
    name: "Unparsed Wikidot include tag",
    re: /<INCLUDED-PAGE\b/i,
    hint: "remove raw converter <INCLUDED-PAGE ...> tags",
  },
  {
    name: "Concatenated Markdown heading",
    re: /[^\n#>\s]#{2,6} [^\s#]/,
    hint: "separate headings from preceding text with a blank line",
  },
  {
    name: "Wikidot tilde horizontal rule",
    re: /^~{4,}[ \t]*$/m,
    hint: "remove stray Wikidot ~~~~ dividers or replace with ---",
  },
  {
    name: "Wikidot 4+ dash horizontal rule",
    re: /^-{4,}[ \t]*$/m,
    hint: "remove stray Wikidot ----/----- dividers or replace with ---",
  },
  {
    name: "Wikidot plus heading",
    re: /^\+{1,6}\*? \S/m,
    hint: "convert Wikidot + heading markup to Markdown # headings or remove leftover nav",
  },
  {
    name: "Raw HTML <sup> note or source",
    re: /<sup>\s*(?:\*\*)?(?:Wiki Note|Note|Clarification|Source):/i,
    hint: "replace raw HTML <sup> note/source wrappers with plain Markdown",
  },
  {
    name: "Stray Wikidot citation bracket",
    re: /\[(?:Apoc|SUE|Alienist HB|DRS|LG|SM—|RW HB|LotS|SA:BG|CotS|SoG|Jester['’]s HB|3PP)[^\]]*\](?!\()/,
    hint: "remove leftover Wikidot inline book citation tags",
  },
  {
    name: "Wikidot block tag",
    re: /\[\[(?:collapsible|note|div|tabview|toc|table|row|h?cell)\b/i,
    hint: "replace Wikidot [[collapsible]]/[[note]]/[[div]]/[[tabview]]/[[toc]]/[[table]] blocks with standard Markdown or HTML <details>",
  },
  {
    name: "Wikidot hex color prefix",
    re: /##[0-9a-fA-F]{6}\|/,
    hint: "remove stray Wikidot ##RRGGBB| color prefix",
  },
  {
    name: "Wikidot trailing line break",
    re: /[ \t]_[ \t]*$/m,
    hint: "remove Wikidot trailing _ line-break marker",
  },
  {
    name: "Glued bold label",
    re: /\*\*[^*\n]+:\*\*[A-Za-z]/,
    hint: "insert a space after bold label colons before following text",
  },
  {
    name: "Glued GFM table",
    re: /^\*\*[^\n]+\*\*\r?\n\|[^\n]+\|\r?\n\|[\s:|-]+\|/m,
    hint: "insert a blank line between table caption and Markdown table header",
  },
  {
    name: "Body Source line",
    re: /^\s*(?:\*{1,2})?Source:\s+\S/im,
    hint: "remove inline Source: lines from Markdown bodies (source attribution comes from the owning book folder)",
  },
];
