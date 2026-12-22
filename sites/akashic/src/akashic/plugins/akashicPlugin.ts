import {
  createCoreBaseFields,
  type WikiPlugin,
} from "@spheres-wiki/core/contracts/entryPlugin";
import { z } from "zod";

const VEIL_KINDS = [
  "standard",
  "trinity",
  "lunar",
  "title",
  "brand",
  "storm",
  "dao",
  "minor",
  "enhanced",
] as const;

function createVeilSchema() {
  return z.object({
    type: z.literal("veil"),
    ...createCoreBaseFields(),
    slots: z.array(z.string()).default([]),
    classes: z.array(z.string()).default([]),
    descriptors: z.array(z.string()).default([]),
    veilKind: z.enum(VEIL_KINDS).default("standard"),
    veilSet: z.string().optional(),
    savingThrow: z.string().optional(),
  });
}

function createConstellationSchema() {
  return z.object({
    type: z.literal("constellation"),
    ...createCoreBaseFields(),
    cosmology: z.string().optional(),
    forms: z.array(z.string()).default([]),
    alignment: z.string().optional(),
  });
}

function createInvestitureSchema() {
  return z.object({
    type: z.literal("investiture"),
    ...createCoreBaseFields(),
    requires: z.string().optional(),
  });
}

function createManeuverSchema() {
  return z.object({
    type: z.literal("maneuver"),
    ...createCoreBaseFields(),
    discipline: z.string().default("radiant-dawn"),
    level: z.number().int().min(1).max(9).default(1),
    maneuverKind: z
      .enum(["strike", "boost", "counter", "stance", "maneuver"])
      .default("maneuver"),
    initiationAction: z.string().optional(),
    range: z.string().optional(),
    target: z.string().optional(),
    duration: z.string().optional(),
    requires: z.string().optional(),
  });
}

export function createAkashicPlugin(): WikiPlugin {
  return {
    name: "akashic",
    entryTypes: [
      {
        type: "veil",
        schema: createVeilSchema(),
        pathPriority: 10,
        inferFromPath(segments) {
          if (segments[0] !== "veils") return null;
          if (segments.length === 2) return { type: "veil", id: segments[1] };
          if (segments.length === 3) {
            return { type: "veil", veilKind: segments[1], id: segments[2] };
          }
          return null;
        },
        urlOf(entry) {
          return typeof entry.id === "string" && entry.id
            ? `/veils/${entry.id}/`
            : null;
        },
      },
      {
        type: "constellation",
        schema: createConstellationSchema(),
        pathPriority: 10,
        inferFromPath(segments) {
          if (segments[0] !== "constellations") return null;
          if (segments.length === 2) {
            return { type: "constellation", id: segments[1] };
          }
          if (segments.length === 3) {
            return {
              type: "constellation",
              cosmology: segments[1],
              id: segments[2],
            };
          }
          return null;
        },
        urlOf(entry) {
          return typeof entry.id === "string" && entry.id
            ? `/astral/constellations/${entry.id}/`
            : null;
        },
      },
      {
        type: "investiture",
        schema: createInvestitureSchema(),
        pathPriority: 10,
        inferFromPath(segments) {
          if (segments.length === 2 && segments[0] === "investitures") {
            return { type: "investiture", id: segments[1] };
          }
          return null;
        },
        urlOf(entry) {
          return typeof entry.id === "string" && entry.id
            ? `/astral/investitures/${entry.id}/`
            : null;
        },
      },
      {
        type: "maneuver",
        schema: createManeuverSchema(),
        pathPriority: 10,
        inferFromPath(segments) {
          if (segments[0] !== "maneuvers") return null;
          if (segments.length === 2) {
            return { type: "maneuver", id: segments[1] };
          }
          if (segments.length === 3) {
            return {
              type: "maneuver",
              discipline: segments[1],
              id: segments[2],
            };
          }
          return null;
        },
        urlOf(entry) {
          return typeof entry.id === "string" && entry.id
            ? `/feats/maneuvers/${entry.id}/`
            : null;
        },
      },
    ],
  };
}
