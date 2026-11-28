function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function parseClassTable(raw, relPath) {
  if (typeof raw !== "string") {
    return isPlainObject(raw)
      ? { value: raw, errors: [] }
      : {
          value: null,
          errors: [`${relPath}: classTable must be an object or JSON string`],
        };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return {
        value: null,
        errors: [`${relPath}: classTable JSON must decode to an object`],
      };
    }
    return { value: parsed, errors: [] };
  } catch (err) {
    return {
      value: null,
      errors: [`${relPath}: invalid classTable JSON (${err.message})`],
    };
  }
}

function validateRowMapLengths(rows, expectedLen, label, relPath) {
  if (!isPlainObject(rows)) {
    return [`${relPath}: ${label} must be an object`];
  }
  const errors = [];
  for (const [lvl, row] of Object.entries(rows)) {
    const actualLen = Array.isArray(row) ? row.length : -1;
    if (actualLen !== expectedLen) {
      const actualLabel = actualLen === -1 ? "non-array" : String(actualLen);
      errors.push(
        `${relPath}: ${label}[${lvl}] length (${actualLabel}) != expected (${expectedLen})`,
      );
    }
  }
  return errors;
}

function hasInvalidCustomSaveHeaders(headers) {
  return (
    headers !== undefined && (!Array.isArray(headers) || headers.length === 0)
  );
}

function validateSaveColumns(table, relPath) {
  const { customSaveHeaders, customSaveRows } = table;
  const errors = [];
  if (hasInvalidCustomSaveHeaders(customSaveHeaders)) {
    errors.push(
      `${relPath}: classTable.customSaveHeaders must be a non-empty array`,
    );
  }
  if (customSaveRows === undefined) return errors;
  const expectedLen = Array.isArray(customSaveHeaders)
    ? customSaveHeaders.length
    : 3;
  return [
    ...errors,
    ...validateRowMapLengths(
      customSaveRows,
      expectedLen,
      "classTable.customSaveRows",
      relPath,
    ),
  ];
}

function hasShiftedLevelOrdinals(extraHeaders, extraRowData) {
  const firstHeader = Array.isArray(extraHeaders)
    ? String(extraHeaders[0] ?? "")
    : "";
  if (firstHeader.includes("Level")) return false;
  if (!isPlainObject(extraRowData)) return false;
  return extraRowData["1"]?.[0] === "1st" && extraRowData["2"]?.[0] === "2nd";
}

function validateExtraColumns(table, relPath) {
  const { extraHeaders, extraRowData } = table;
  if (extraRowData === undefined) return [];
  const expectedLen = Array.isArray(extraHeaders) ? extraHeaders.length : 0;
  const errors = validateRowMapLengths(
    extraRowData,
    expectedLen,
    "classTable.extraRowData",
    relPath,
  );
  if (hasShiftedLevelOrdinals(extraHeaders, extraRowData)) {
    const firstHeader = Array.isArray(extraHeaders)
      ? String(extraHeaders[0] ?? "")
      : "";
    errors.push(
      `${relPath}: classTable.extraRowData appears to contain shifted level ordinals under "${firstHeader}"`,
    );
  }
  return errors;
}

/** Validate class progression table JSON structure and column counts. */
export function validateClassTable(classTable, relPath) {
  if (classTable === undefined || classTable === null) return [];
  const { value, errors } = parseClassTable(classTable, relPath);
  if (!value) return errors;
  return [
    ...validateSaveColumns(value, relPath),
    ...validateExtraColumns(value, relPath),
  ];
}
