#!/usr/bin/env node
// Single-pass validation: v2 consistency (id matches filename) + tag integrity.
// Delegates all validation logic to the portable `verifyContentEntries` engine.
import { verifyContentEntries } from "./lib/content-entries-check.mjs";
import {
  loadVerifyConfig,
  resolveConfigSection,
} from "./lib/verify-config.mjs";

const config = await loadVerifyConfig();
const contentValidation = await resolveConfigSection(
  config.contentValidation,
  config,
);

if (!contentValidation) {
  throw new Error(
    "Missing `contentValidation` configuration in wiki.verify.config.mjs.",
  );
}

const result = verifyContentEntries(config.contentDir, {
  inferFromPath: contentValidation.inferFromPath,
  validEditions: contentValidation.validEditions,
  editionSystems: contentValidation.editionSystems,
  builtinTags: contentValidation.builtinTags,
  isSyntheticTag: contentValidation.isSyntheticTag,
  bodyMarkupRules: contentValidation.bodyMarkupRules,
  tagRuleOptions: contentValidation.tagRuleOptions,
  validateClassTable: contentValidation.validateClassTable,
  validBookLicenses: contentValidation.validBookLicenses,
});

if (!result.passed) {
  for (const err of result.errors) console.error(err);
  console.error("\nValidation FAILED.");
  process.exit(1);
}

console.log(
  `Validation passed. ${result.filesChecked} files checked, ${result.definedTagCount} tags defined, ${result.referencedTagCount} unique tags referenced.`,
);
