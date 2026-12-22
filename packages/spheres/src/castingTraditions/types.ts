export type AbilityScore = "str" | "dex" | "con" | "int" | "wis" | "cha";

export type DrawbackKind = "general" | "sphere" | "dual-sphere";
export type DrawbackBuyoff = "talent" | "feat" | "none" | "custom";
export type TraditionKind = "standard" | "custom" | "card" | "variant";
export type TraditionMagicType =
  "arcane" | "divine" | "psychic" | "other" | "none" | "custom";

export type TraditionCam = {
  mode: "fixed" | "choose-one" | "highest";
  abilities: AbilityScore[];
};

export type AllowedCam = {
  ability: AbilityScore;
  mode: "always" | "if-higher-than-base" | "fixed";
};

export type EntryBodyFields = {
  snippet?: string;
  bodyHtml?: string;
  bodyPlain?: string;
};

export type EntryRef = {
  id: string;
  label?: string;
  kind?: "drawback" | "sphere-drawback" | "boon" | "feat" | "talent";
  count?: number;
  option?: string;
  sphere?: string;
  sourceBook?: string;
};

export type TraditionPredicate =
  | { drawback: string }
  | { boon: string }
  | { choice: string }
  | { not: TraditionPredicate }
  | { all: TraditionPredicate[] }
  | { any: TraditionPredicate[] };

export type TraditionRule =
  | {
      op: "allow-cam";
      ability: AbilityScore;
      mode: "always" | "if-higher-than-base";
      when?: TraditionPredicate;
    }
  | {
      op: "set-cam";
      abilities: AbilityScore[];
      mode: "fixed" | "choose-one" | "highest";
      when?: TraditionPredicate;
    }
  | { op: "add-drawback-value"; value: number; when?: TraditionPredicate }
  | {
      op: "add-bonus-spell-points";
      formula: string;
      when?: TraditionPredicate;
    }
  | {
      op: "grant-talent";
      sphere?: string;
      talent?: string;
      selector?: string;
      when?: TraditionPredicate;
    }
  | {
      op: "grant-feat";
      feat?: string;
      selector?: string;
      when?: TraditionPredicate;
    }
  | { op: "require-choice"; choice: string; when?: TraditionPredicate }
  | { op: "export-note"; text: string; when?: TraditionPredicate };

export type TraditionChoiceOption = {
  id: string;
  label: string;
  grants?: EntryRef[];
  addsDrawbackValue?: number;
  requires?: TraditionPredicate;
};

export type TraditionChoice = {
  id: string;
  label: string;
  selector?: "drawback" | "sphere-drawback" | "boon" | "feat" | "talent";
  min?: number;
  max?: number;
  options: TraditionChoiceOption[];
};

export type RepeatRule = {
  min?: number;
  max?: number;
  valueMode?: "flat" | "per-selection" | "scaling";
};

export type DrawbackRuleData = EntryBodyFields & {
  id: string;
  name: string;
  drawbackKind: DrawbackKind;
  drawbackValue: number;
  sphere?: string;
  canonicalSphere?: string;
  spheres?: string[];
  canonicalSpheres?: string[];
  grants?: EntryRef[];
  buyoff?: DrawbackBuyoff;
  repeat?: RepeatRule;
  choices?: TraditionChoice[];
  requires?: TraditionPredicate;
  incompatible?: string[];
  rules?: TraditionRule[];
};

export type BoonRuleData = EntryBodyFields & {
  id: string;
  name: string;
  boonCost: number;
  repeat?: RepeatRule;
  choices?: TraditionChoice[];
  requires?: TraditionPredicate;
  incompatible?: string[];
  rules?: TraditionRule[];
};

export type TraditionRuleData = {
  id: string;
  name: string;
  traditionKind: TraditionKind;
  magicType?: TraditionMagicType;
  cam: TraditionCam;
  drawbacks: EntryRef[];
  sphereDrawbacks?: EntryRef[];
  boons: EntryRef[];
  choices?: TraditionChoice[];
  choiceSelections?: Record<string, string[]>;
  rules?: TraditionRule[];
};

export type TraditionRuleStore = {
  drawbacks: readonly DrawbackRuleData[];
  boons: readonly BoonRuleData[];
  traditions?: readonly TraditionRuleData[];
};

export type SpheresBaseEntry = {
  id: string;
  canonicalId?: string;
  name: string;
  sourceBook: string;
  edition?: string;
  tags: string[];
  modifies?: string;
  summary?: string;
};

export type DrawbackEntry = SpheresBaseEntry &
  DrawbackRuleData & {
    type: "drawback";
    system: string;
  };

export type BoonEntry = SpheresBaseEntry &
  BoonRuleData & {
    type: "boon";
    system: string;
  };

export type TraditionEntry = SpheresBaseEntry &
  TraditionRuleData & {
    type: "tradition";
    system: string;
    classes?: string[];
    parentTradition?: string;
    notes?: string[];
  };

export type TraditionSelection = {
  traditionId?: string;
  name?: string;
  notes?: string;
  cam?: AbilityScore;
  camOverride?: boolean;
  manualGeneralDrawbackValue?: number;
  manualBoonSlots?: number;
  drawbacks: EntryRef[];
  sphereDrawbacks?: EntryRef[];
  boons: EntryRef[];
  choices?: Record<string, string[]>;
};

export type TraditionDraft = {
  traditionId?: string;
  name?: string;
  notes?: string;
  cam?: AbilityScore;
  camOverride: boolean;
  manualGeneralDrawbackValue: number;
  manualBoonSlots: number;
  drawbacks: EntryRef[];
  sphereDrawbacks: EntryRef[];
  boons: EntryRef[];
  choices?: Record<string, string[]>;
};

export type TraditionData = {
  drawbacks: DrawbackEntry[];
  boons: BoonEntry[];
  traditions?: TraditionEntry[];
};

export type ResolvedTraditionState = {
  selection: TraditionSelection;
  tradition?: TraditionRuleData;
  choices: TraditionChoice[];
  drawbacks: Array<{ ref: EntryRef; entry: DrawbackRuleData }>;
  sphereDrawbacks: Array<{ ref: EntryRef; entry: DrawbackRuleData }>;
  boons: Array<{ ref: EntryRef; entry: BoonRuleData }>;
};

export type TraditionDiagnostic = {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  sourceIds: string[];
};

export type TraditionSummary = {
  state: ResolvedTraditionState;
  rawGeneralDrawbackValue: number;
  manualGeneralDrawbackValue: number;
  totalGeneralDrawbackValue: number;
  rawBoonSlots: number;
  boonSlotsFromGdv: number;
  manualBoonSlots: number;
  totalBoonSlots: number;
  usedBoonSlots: number;
  unspentGeneralDrawbackValue: number;
  bonusSpellPoints: string | null;
  allowedCams: AllowedCam[];
  camOverride: boolean;
  diagnostics: TraditionDiagnostic[];
};

export type SaveStatus =
  | { kind: "idle" }
  | { kind: "dirty" }
  | { kind: "saved"; label: "Saved" | "Imported" }
  | { kind: "error"; message: string };

export type ResetConfirmationState =
  { kind: "idle" } | { kind: "confirming"; expiresAt: number };

export type UrlSyncState =
  { kind: "hydrating" } | { kind: "clean" } | { kind: "dirty"; dueAt: number };
