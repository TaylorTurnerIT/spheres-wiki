export type AbilityScore = "str" | "dex" | "con" | "int" | "wis" | "cha";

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

export type DrawbackEntry = SpheresBaseEntry & {
  type: "drawback";
  system: string;
  drawbackKind: "general" | "sphere" | "dual-sphere";
  drawbackValue: number;
  sphere?: string;
  canonicalSphere?: string;
  spheres?: string[];
  grants?: EntryRef[];
  buyoff?: "talent" | "feat" | "none" | "custom";
  repeat?: RepeatRule;
  choices?: TraditionChoice[];
  requires?: TraditionPredicate;
  incompatible?: string[];
  rules?: TraditionRule[];
};

export type BoonEntry = SpheresBaseEntry & {
  type: "boon";
  system: string;
  boonCost: number;
  repeat?: RepeatRule;
  choices?: TraditionChoice[];
  requires?: TraditionPredicate;
  incompatible?: string[];
  rules?: TraditionRule[];
};

export type TraditionEntry = SpheresBaseEntry & {
  type: "tradition";
  system: string;
  traditionKind: "standard" | "custom" | "card" | "variant";
  magicType?: "arcane" | "divine" | "psychic" | "other" | "none" | "custom";
  cam: {
    mode: "fixed" | "choose-one" | "highest";
    abilities: AbilityScore[];
  };
  drawbacks: EntryRef[];
  sphereDrawbacks?: EntryRef[];
  boons: EntryRef[];
  choices?: TraditionChoice[];
  choiceSelections?: Record<string, string[]>;
  classes?: string[];
  parentTradition?: string;
  notes?: string[];
  rules?: TraditionRule[];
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

export type TraditionData = {
  drawbacks: DrawbackEntry[];
  boons: BoonEntry[];
  traditions?: TraditionEntry[];
};

export type ResolvedTraditionState = {
  selection: TraditionSelection;
  tradition?: TraditionEntry;
  choices: TraditionChoice[];
  drawbacks: Array<{ ref: EntryRef; entry: DrawbackEntry }>;
  sphereDrawbacks: Array<{ ref: EntryRef; entry: DrawbackEntry }>;
  boons: Array<{ ref: EntryRef; entry: BoonEntry }>;
};

export type TraditionDiagnostic = {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  sourceIds: string[];
};
