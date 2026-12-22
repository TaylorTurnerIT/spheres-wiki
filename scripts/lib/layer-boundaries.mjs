// Extended state-machine architecture & bundle boundary verifier (Gate 4).
//
// Uses the TypeScript compiler AST (plus Astro frontmatter / <script> section
// extraction) to build a typed module graph with exact `runtime-import` vs
// `type-import` edges, then runs a guarded state machine over all reachable
// paths via BFS:
//   State = (originLayer, env)
//   - Retired legacy directories invariant:
//       no files may exist under src/lib/, src/components/, or src/layouts/
//   - Transitive layer isolation:
//       core  -> cannot reach pf1e, spheres, site-config, pages, data, legacy, astro:content, /src/content/
//       pf1e  -> cannot reach spheres, site-config, pages, data, or legacy
//   - Transitive client runtime isolation (runtime-import edges only):
//       client / preferences-client -> cannot reach node:*, astro:content, virtual:wiki-config/site
//       client (non-preferences)    -> cannot reach heavy theme-builder modules (themeSynth, colorPareto)
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const RETIRED_LEGACY_PREFIXES = ["src/lib/", "src/components/", "src/layouts/"];

const CORE_FORBIDDEN_LAYERS = new Set([
  "pf1e",
  "spheres-pkg",
  "spheres",
  "akashic",
  "site-config",
  "pages",
  "data",
  "styles",
  "legacy",
]);

const PF1E_FORBIDDEN_LAYERS = new Set([
  "spheres-pkg",
  "spheres",
  "akashic",
  "site-config",
  "pages",
  "data",
  "legacy",
]);

const SPHERES_PKG_FORBIDDEN_LAYERS = new Set([
  "pf1e",
  "spheres",
  "akashic",
  "site-config",
  "pages",
  "data",
  "styles",
  "legacy",
]);

const PREFERENCES_ONLY_MODULES = new Set([
  "packages/core/src/theme/themeSynth.ts",
  "packages/core/src/theme/colorPareto.ts",
  "src/core/theme/themeSynth.ts",
  "src/core/theme/colorPareto.ts",
]);

const RESOLVE_EXTENSIONS = [
  "",
  ".ts",
  ".css.ts",
  ".tsx",
  ".mjs",
  ".js",
  ".astro",
  ".css",
  "/index.ts",
  "/index.tsx",
  "/index.mjs",
  "/index.js",
];

function normalizePosix(filePath) {
  return filePath.replaceAll("\\", "/").replace(/^\.\//, "");
}

function stripSitePrefix(relPath) {
  return relPath.replace(/^sites\/[^/]+\//, "");
}

function isRetiredLegacyPath(relPath) {
  const normalized = stripSitePrefix(normalizePosix(relPath));
  return RETIRED_LEGACY_PREFIXES.some((prefix) =>
    normalized.startsWith(prefix),
  );
}

function classifyLayer(relPath) {
  const normalized = normalizePosix(relPath);
  if (
    normalized.startsWith("packages/core/src/") ||
    normalized.startsWith("src/core/")
  ) {
    return "core";
  }
  if (
    normalized.startsWith("packages/pf1e/src/") ||
    normalized.startsWith("src/pf1e/")
  ) {
    return "pf1e";
  }
  if (normalized.startsWith("packages/spheres/src/")) return "spheres-pkg";
  const siteLocal = stripSitePrefix(normalized);
  if (siteLocal.startsWith("src/spheres/")) return "spheres";
  if (siteLocal.startsWith("src/akashic/")) return "akashic";
  if (siteLocal.startsWith("src/config/")) return "site-config";
  if (siteLocal.startsWith("src/pages/")) return "pages";
  if (siteLocal.startsWith("src/data/")) return "data";
  if (siteLocal.startsWith("src/styles/")) return "styles";
  if (siteLocal === "src/content.config.ts" || siteLocal === "src/env.d.ts") {
    return "root-entry";
  }
  if (isRetiredLegacyPath(normalized)) return "legacy";
  if (siteLocal.startsWith("src/")) return "legacy";
  return "external";
}

function lineNumberAt(text, offset) {
  let line = 1;
  for (let i = 0; i < offset; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function isTypeOnlyImportDecl(node) {
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  if (clause.name) return false;
  const bindings = clause.namedBindings;
  if (!bindings || !ts.isNamedImports(bindings)) return false;
  return (
    bindings.elements.length > 0 &&
    bindings.elements.every((el) => el.isTypeOnly)
  );
}

function isTypeOnlyExportDecl(node) {
  if (node.isTypeOnly) return true;
  const clause = node.exportClause;
  if (!clause || !ts.isNamedExports(clause)) return false;
  return (
    clause.elements.length > 0 && clause.elements.every((el) => el.isTypeOnly)
  );
}

function classifySpecialSpecifier(specifier) {
  if (specifier === "astro:content" || specifier.startsWith("astro:content/")) {
    return "astro-content";
  }
  if (specifier === "virtual:wiki-config/theme") return "virtual-theme";
  if (specifier === "virtual:wiki-config/site") return "virtual-site";
  if (specifier.startsWith("node:")) return "node-builtin";
  if (specifier.includes("/src/content/")) return "content-glob";
  return null;
}

function isImportMetaGlobCall(node) {
  if (!ts.isCallExpression(node)) return false;
  const expr = node.expression;
  if (!ts.isPropertyAccessExpression(expr) || expr.name.text !== "glob") {
    return false;
  }
  const obj = expr.expression;
  return (
    ts.isMetaProperty(obj) &&
    obj.keywordToken === ts.SyntaxKind.ImportKeyword &&
    obj.name.text === "meta"
  );
}

function collectGlobStringEdges(node, sourceFile, lineOffset, edges) {
  const firstArg = node.arguments[0];
  if (!firstArg) return;
  const literals = ts.isStringLiteralLike(firstArg)
    ? [firstArg]
    : ts.isArrayLiteralExpression(firstArg)
      ? firstArg.elements.filter((el) => ts.isStringLiteralLike(el))
      : [];
  for (const lit of literals) {
    if (!lit.text.includes("/src/content/")) continue;
    const pos = sourceFile.getLineAndCharacterOfPosition(lit.getStart());
    edges.push({
      specifier: lit.text,
      kind: "content-glob",
      line: lineOffset + pos.line + 1,
    });
  }
}

function extractTsEdges(code, virtualName, lineOffset = 0) {
  const scriptKind = virtualName.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    virtualName,
    code,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );
  const edges = [];

  function pushEdge(specifier, isTypeOnly, posNode) {
    const special = classifySpecialSpecifier(specifier);
    const kind = special ?? (isTypeOnly ? "type-import" : "runtime-import");
    const pos = sourceFile.getLineAndCharacterOfPosition(posNode.getStart());
    edges.push({ specifier, kind, line: lineOffset + pos.line + 1 });
  }

  function visit(node) {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      pushEdge(node.moduleSpecifier.text, isTypeOnlyImportDecl(node), node);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      pushEdge(node.moduleSpecifier.text, isTypeOnlyExportDecl(node), node);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      pushEdge(node.arguments[0].text, false, node);
    } else if (isImportMetaGlobCall(node)) {
      collectGlobStringEdges(node, sourceFile, lineOffset, edges);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return edges;
}

function extractCssEdges(source) {
  const cleaned = source.replace(/\/\*[\s\S]*?\*\//g, (m) =>
    m.replace(/[^\n]/g, " "),
  );
  const edges = [];
  const pattern = /@import\s+(?:url\(\s*)?["']([^"']+)["']\s*\)?/g;
  let match;
  while ((match = pattern.exec(cleaned)) !== null) {
    edges.push({
      specifier: match[1],
      kind: "runtime-import",
      line: lineNumberAt(cleaned, match.index),
    });
  }
  return edges;
}

function extractAstroSections(source) {
  let frontmatter = null;
  let bodyStart = 0;

  const fmMatch = source.match(
    /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/,
  );
  if (fmMatch) {
    frontmatter = { code: fmMatch[1], lineOffset: 1 };
    bodyStart = fmMatch[0].length;
  }

  const clientScripts = [];
  const body = source.slice(bodyStart);
  const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptPattern.exec(body)) !== null) {
    const attrs = match[1] ?? "";
    if (/\bis:inline\b/i.test(attrs)) continue;
    if (/type\s*=\s*["']application\/ld\+json["']/i.test(attrs)) continue;
    const tagEndOffset = bodyStart + match.index + match[0].indexOf(">") + 1;
    clientScripts.push({
      code: match[2],
      lineOffset: lineNumberAt(source, tagEndOffset) - 1,
    });
  }

  return { frontmatter, clientScripts };
}

function resolveCandidateFile(base, knownFiles) {
  if (!knownFiles) return base;
  if (base.endsWith(".css") && knownFiles.has(`${base}.ts`)) {
    return `${base}.ts`;
  }
  for (const ext of RESOLVE_EXTENSIONS) {
    const candidate = `${base}${ext}`;
    if (knownFiles.has(candidate)) return candidate;
  }
  return null;
}

function resolveAliasBase(fromRelPath, specifier, knownFiles) {
  const sub = specifier.slice(2);
  const siteMatch = normalizePosix(fromRelPath).match(/^(sites\/[^/]+)\//);
  if (siteMatch) {
    return `${siteMatch[1]}/src/${sub}`;
  }
  if (knownFiles) {
    const siteCandidate = `sites/spheres/src/${sub}`;
    if (resolveCandidateFile(siteCandidate, knownFiles)) {
      return siteCandidate;
    }
  }
  return `src/${sub}`;
}

function resolveLocalPath(fromRelPath, specifier, knownFiles) {
  let base = null;
  if (specifier.startsWith("@spheres-wiki/core/")) {
    base = `packages/core/src/${specifier.slice("@spheres-wiki/core/".length)}`;
  } else if (specifier.startsWith("@spheres-wiki/pf1e/")) {
    base = `packages/pf1e/src/${specifier.slice("@spheres-wiki/pf1e/".length)}`;
  } else if (specifier.startsWith("@spheres-wiki/spheres/")) {
    base = `packages/spheres/src/${specifier.slice("@spheres-wiki/spheres/".length)}`;
  } else if (specifier.startsWith("@/")) {
    base = resolveAliasBase(fromRelPath, specifier, knownFiles);
  } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const fromDir = path.posix.dirname(normalizePosix(fromRelPath));
    base = normalizePosix(path.posix.join(fromDir, specifier));
  } else {
    return null;
  }

  return resolveCandidateFile(base, knownFiles) ?? base;
}

function resolveFileEdges(relPath, source, knownFiles) {
  const normalized = normalizePosix(relPath);
  const resolveList = (rawEdges) =>
    rawEdges.map((edge) => ({
      ...edge,
      target:
        edge.kind === "runtime-import" || edge.kind === "type-import"
          ? resolveLocalPath(normalized, edge.specifier, knownFiles)
          : null,
    }));

  if (normalized.endsWith(".astro")) {
    const { frontmatter, clientScripts } = extractAstroSections(source);
    return {
      ssrEdges: frontmatter
        ? resolveList(
            extractTsEdges(
              frontmatter.code,
              `${normalized}.frontmatter.ts`,
              frontmatter.lineOffset,
            ),
          )
        : [],
      clientEdges: clientScripts.flatMap((script, i) =>
        resolveList(
          extractTsEdges(
            script.code,
            `${normalized}.script${i}.ts`,
            script.lineOffset,
          ),
        ),
      ),
    };
  }

  if (normalized.endsWith(".css")) {
    return {
      ssrEdges: resolveList(extractCssEdges(source)),
      clientEdges: [],
    };
  }

  return {
    ssrEdges: resolveList(extractTsEdges(source, normalized, 0)),
    clientEdges: [],
  };
}

function evaluateLayerTransition(originLayer, edge) {
  if (originLayer === "core") {
    if (edge.kind === "astro-content") {
      return {
        ok: false,
        rule: "core-no-content",
        reason:
          "src/core/ must not depend on `astro:content` (inject loaders from the site layer)",
      };
    }
    if (edge.kind === "content-glob") {
      return {
        ok: false,
        rule: "core-no-content",
        reason: "src/core/ must not reference `/src/content/` directly",
      };
    }
    if (edge.target) {
      const targetLayer = classifyLayer(edge.target);
      if (CORE_FORBIDDEN_LAYERS.has(targetLayer)) {
        return {
          ok: false,
          rule: "core-layer-isolation",
          reason: `src/core/ cannot reach \`${edge.target}\` (${targetLayer} layer is above core)`,
        };
      }
    }
  }

  if (originLayer === "pf1e" && edge.target) {
    const targetLayer = classifyLayer(edge.target);
    if (PF1E_FORBIDDEN_LAYERS.has(targetLayer)) {
      return {
        ok: false,
        rule: "pf1e-layer-isolation",
        reason: `src/pf1e/ cannot reach \`${edge.target}\` (${targetLayer} is site-specific)`,
      };
    }
  }

  if (originLayer === "spheres-pkg" && edge.target) {
    const targetLayer = classifyLayer(edge.target);
    if (SPHERES_PKG_FORBIDDEN_LAYERS.has(targetLayer)) {
      return {
        ok: false,
        rule: "spheres-pkg-layer-isolation",
        reason: `packages/spheres/ cannot reach \`${edge.target}\` (${targetLayer} is outside @spheres-wiki/spheres)`,
      };
    }
  }

  return { ok: true };
}

function evaluateClientTransition(env, edge) {
  if (edge.kind === "type-import") return { ok: true, traverse: false };

  if (edge.kind === "astro-content" || edge.kind === "node-builtin") {
    return {
      ok: false,
      rule: "client-no-server-runtime",
      reason: `client bundle cannot reach server module \`${edge.specifier}\``,
    };
  }
  if (edge.kind === "virtual-site") {
    return {
      ok: false,
      rule: "client-no-site-config",
      reason:
        "client bundle must not import `virtual:wiki-config/site` (use `virtual:wiki-config/theme`)",
    };
  }
  if (
    edge.specifier === "@vanilla-extract/recipes" ||
    edge.target?.endsWith(".recipes.css.ts")
  ) {
    return {
      ok: false,
      rule: "client-no-ve-recipes",
      reason: `client bundle must not import \`${edge.target ?? edge.specifier}\` (@vanilla-extract/recipes is SSR-only)`,
    };
  }
  if (
    env === "client" &&
    edge.target &&
    PREFERENCES_ONLY_MODULES.has(edge.target)
  ) {
    return {
      ok: false,
      rule: "client-chunk-budget",
      reason: `non-preferences client bundle cannot reach \`${edge.target}\` (isolated to /preferences/ for 200KB chunk budget)`,
    };
  }
  return { ok: true, traverse: true };
}

function formatTrace(steps) {
  return steps
    .map((step, i) =>
      i === 0
        ? `${step.node}:${step.line}`
        : `--(${step.kind})--> ${step.node}${step.line ? `:${step.line}` : ""}`,
    )
    .join(" ");
}

function runLayerReachability(startFile, originLayer, graph) {
  const violations = [];
  const visited = new Set([startFile]);
  const queue = [{ file: startFile, trace: [] }];

  while (queue.length > 0) {
    const current = queue.shift();
    const node = graph.get(current.file);
    if (!node) continue;

    for (const edge of [...node.ssrEdges, ...node.clientEdges]) {
      const verdict = evaluateLayerTransition(originLayer, edge);
      const stepTrace = [
        ...current.trace,
        { node: current.file, line: edge.line, kind: edge.kind },
      ];
      if (!verdict.ok) {
        const endTarget = edge.target ?? edge.specifier;
        const traceText =
          current.trace.length === 0
            ? `${startFile}:${edge.line}`
            : `${formatTrace(stepTrace)} --(${edge.kind})--> ${endTarget}`;
        violations.push(`${traceText}: [${verdict.rule}] ${verdict.reason}`);
        continue;
      }
      if (edge.target && !visited.has(edge.target) && graph.has(edge.target)) {
        visited.add(edge.target);
        queue.push({ file: edge.target, trace: stepTrace });
      }
    }
  }
  return violations;
}

function stepClientEdges(edges, tracePrefix, env, state) {
  for (const edge of edges) {
    const verdict = evaluateClientTransition(env, edge);
    const trace = [
      ...tracePrefix,
      { node: state.nodeLabel, line: edge.line, kind: edge.kind },
    ];
    if (!verdict.ok) {
      const targetLabel = edge.target ?? edge.specifier;
      const prefix =
        tracePrefix.length === 0
          ? `${state.nodeLabel}:${edge.line}`
          : `${formatTrace(trace)} --(${edge.kind})--> ${targetLabel}`;
      state.violations.push(`${prefix}: [${verdict.rule}] ${verdict.reason}`);
      continue;
    }
    if (
      verdict.traverse &&
      edge.target &&
      !state.visited.has(edge.target) &&
      state.graph.has(edge.target)
    ) {
      state.visited.add(edge.target);
      state.queue.push({ file: edge.target, trace });
    }
  }
}

function runClientReachability(startFile, env, graph) {
  const startNode = graph.get(startFile);
  if (!startNode || startNode.clientEdges.length === 0) return [];

  const state = {
    graph,
    visited: new Set(),
    queue: [],
    violations: [],
    nodeLabel: `${startFile} [${env}]`,
  };
  stepClientEdges(startNode.clientEdges, [], env, state);

  while (state.queue.length > 0) {
    const current = state.queue.shift();
    const node = graph.get(current.file);
    if (!node) continue;
    state.nodeLabel = current.file;
    stepClientEdges(node.ssrEdges, current.trace, env, state);
  }

  return state.violations;
}

/**
 * Run the full guarded state machine across an in-memory file map
 * (`Record<repoRelativePath, sourceCode>`). Used directly by both unit tests
 * and `checkLayerBoundaries`.
 */
export function verifyBoundaryStateMachine(fileSources) {
  const knownFiles = new Set(
    Object.keys(fileSources).map((rel) => normalizePosix(rel)),
  );
  const graph = new Map();
  for (const [relPath, source] of Object.entries(fileSources)) {
    const normalized = normalizePosix(relPath);
    graph.set(normalized, resolveFileEdges(normalized, source, knownFiles));
  }

  const violations = [];
  for (const relPath of knownFiles) {
    if (relPath.endsWith(".css.ts")) {
      const shadowedCss = relPath.slice(0, -3);
      if (knownFiles.has(shadowedCss)) {
        violations.push(
          `${shadowedCss}: [ve-css-shadowing] plain stylesheet shadows Vanilla Extract module \`${relPath}\``,
        );
      }
    }
    if (isRetiredLegacyPath(relPath)) {
      violations.push(
        `${relPath}: [no-legacy-directories] src/lib/, src/components/, and src/layouts/ are retired; move modules to src/core/, src/pf1e/, or src/spheres/`,
      );
    }
    const layer = classifyLayer(relPath);
    if (layer === "core" || layer === "pf1e" || layer === "spheres-pkg") {
      violations.push(...runLayerReachability(relPath, layer, graph));
    }
    if (relPath.endsWith(".astro")) {
      const env = stripSitePrefix(relPath).startsWith("src/pages/preferences/")
        ? "preferences-client"
        : "client";
      violations.push(...runClientReachability(relPath, env, graph));
    }
  }

  return [...new Set(violations)];
}

/** Convenience single-file check (delegates to `verifyBoundaryStateMachine`). */
export function findLayerBoundaryViolations(relPath, source) {
  return verifyBoundaryStateMachine({ [normalizePosix(relPath)]: source });
}

export function checkLayerBoundaries(files, rootDir) {
  const fileSources = {};
  for (const file of files) {
    const rel = normalizePosix(path.relative(rootDir, file));
    fileSources[rel] = fs.readFileSync(file, "utf8");
  }
  return verifyBoundaryStateMachine(fileSources);
}
