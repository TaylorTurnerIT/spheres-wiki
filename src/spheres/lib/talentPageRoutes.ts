// Ruleset-agnostic static-path helpers for `[system]/[sphere]/[talent].astro`.
// Zero dependencies on `@/pf1e/` or `@/config/`; edition pairing and
// supersession hooks are injected by the site route wrapper.

import type {
  CoreBookMeta,
  CoreEntryStore,
  CoreTagEntry,
  RawCollectionEntry,
} from "@spheres-wiki/core/contracts/entryPlugin";
import {
  buildSystemIdIndex,
  systemIdKey,
} from "@spheres-wiki/core/lib/systemKey";
import type {
  SphereEntryLike,
  TalentEntryLike,
} from "@/spheres/lib/sphereTypes";

export interface TalentPageProps<
  TTalent extends TalentEntryLike = TalentEntryLike,
  TSphere extends SphereEntryLike = SphereEntryLike,
  TEdition = unknown,
> {
  talent: TTalent;
  sphere: TSphere;
  dualSphere?: TSphere;
  collEntry: RawCollectionEntry | undefined;
  sourceBook: CoreBookMeta | undefined;
  tagMap: ReadonlyMap<string, CoreTagEntry>;
  bookMetaMap: ReadonlyMap<string, CoreBookMeta>;
  edition?: TEdition;
  supersededByPolished: boolean;
  patchBooks: readonly string[];
}

interface BuildTalentStaticPathsOptions<
  TTalent extends TalentEntryLike = TalentEntryLike,
  TSphere extends SphereEntryLike = SphereEntryLike,
  TEdition = unknown,
> {
  readonly store: CoreEntryStore<any, any, any>;
  readonly systems: readonly string[];
  readonly getEdition?: (
    talent: TTalent,
    sphere: TSphere,
  ) => TEdition | undefined;
  readonly isSuperseded?: (talent: TTalent) => boolean;
  readonly cacheKeyOf?: (
    collEntry: RawCollectionEntry | undefined,
    edition: TEdition | undefined,
  ) => Record<string, string>;
}

interface TalentStaticPath<
  TTalent extends TalentEntryLike = TalentEntryLike,
  TSphere extends SphereEntryLike = SphereEntryLike,
  TEdition = unknown,
> {
  params: { system: string; sphere: string; talent: string };
  props: TalentPageProps<TTalent, TSphere, TEdition>;
  cacheKey?: string;
}

/** Whether a talent has a detail route under `sphereId`. */
function talentRoutesTo(talent: TalentEntryLike, sphereId: string): boolean {
  return (
    talent.sphere === sphereId ||
    talent.dualSphere === sphereId ||
    talent.dualSphere === "any"
  );
}

/**
 * Resolve every sphere of `talent.system` that lists `talent`. Uses the
 * `{system}:{id}` index directly except for universal `dualSphere: "any"` talents.
 */
export function resolveTalentRouteSpheres<
  TTalent extends TalentEntryLike,
  TSphere extends SphereEntryLike,
>(
  talent: TTalent,
  spheres: readonly TSphere[],
  sphereIndex: ReadonlyMap<string, TSphere>,
): TSphere[] {
  if (talent.dualSphere !== "any") {
    const named = new Set([talent.sphere, talent.dualSphere]);
    return [...named].flatMap((id) => {
      const sphere = id
        ? sphereIndex.get(systemIdKey(talent.system, id))
        : undefined;
      return sphere ? [sphere] : [];
    });
  }
  return spheres.filter(
    (sphere) =>
      sphere.system === talent.system && talentRoutesTo(talent, sphere.id),
  );
}

function resolveOtherSphere<
  TTalent extends TalentEntryLike,
  TSphere extends SphereEntryLike,
>(
  talent: TTalent,
  routeSphere: TSphere,
  dualSphereEntry: TSphere | undefined,
  sphereIndex: ReadonlyMap<string, TSphere>,
): TSphere | undefined {
  if (dualSphereEntry && dualSphereEntry.id !== routeSphere.id) {
    return dualSphereEntry;
  }
  if (routeSphere.id !== talent.sphere) {
    return sphereIndex.get(systemIdKey(talent.system, talent.sphere));
  }
  return undefined;
}

function buildTalentPathsForEntry<
  TTalent extends TalentEntryLike,
  TSphere extends SphereEntryLike,
  TEdition,
>(
  talent: TTalent,
  spheres: readonly TSphere[],
  sphereIndex: ReadonlyMap<string, TSphere>,
  options: BuildTalentStaticPathsOptions<TTalent, TSphere, TEdition>,
): TalentStaticPath<TTalent, TSphere, TEdition>[] {
  const { store, getEdition, isSuperseded, cacheKeyOf } = options;
  const bookMetaMap = store.books as ReadonlyMap<string, CoreBookMeta>;
  const tagMap = store.tags as ReadonlyMap<string, CoreTagEntry>;
  const collEntry = store.rawEntryOf("talent", talent.system, talent.id);
  const dualSphereEntry =
    talent.dualSphere && talent.dualSphere !== "any"
      ? sphereIndex.get(systemIdKey(talent.system, talent.dualSphere))
      : undefined;
  const patchBooks = store.patchBooksOf("talent", talent.system, talent.id);
  const sourceBook = bookMetaMap.get(talent.sourceBook);
  const supersededByPolished = isSuperseded?.(talent) ?? false;

  return resolveTalentRouteSpheres(talent, spheres, sphereIndex).map(
    (sphere) => {
      const edition = getEdition?.(talent, sphere);
      const cacheKeyProps = cacheKeyOf?.(collEntry, edition) ?? {};
      return {
        params: { system: talent.system, sphere: sphere.id, talent: talent.id },
        props: {
          talent,
          sphere,
          dualSphere: resolveOtherSphere(
            talent,
            sphere,
            dualSphereEntry,
            sphereIndex,
          ),
          collEntry,
          sourceBook,
          tagMap,
          bookMetaMap,
          edition,
          supersededByPolished,
          patchBooks,
        },
        ...cacheKeyProps,
      };
    },
  );
}

/**
 * Ruleset-agnostic `getStaticPaths()` builder for `[system]/[sphere]/[talent].astro`.
 */
export function buildTalentStaticPaths<
  TTalent extends TalentEntryLike = TalentEntryLike,
  TSphere extends SphereEntryLike = SphereEntryLike,
  TEdition = unknown,
>(
  options: BuildTalentStaticPathsOptions<TTalent, TSphere, TEdition>,
): TalentStaticPath<TTalent, TSphere, TEdition>[] {
  const { store, systems } = options;
  const talentMap = store.of<TTalent>("talent");
  const sphereMap = store.of<TSphere>("sphere");
  const spheres = [...sphereMap.values()];
  const sphereIndex = buildSystemIdIndex(spheres);
  const systemSet = new Set(systems);

  const talentsBySystem = new Map<string, TTalent[]>();
  for (const talent of talentMap.values()) {
    if (!systemSet.has(talent.system)) continue;
    const list = talentsBySystem.get(talent.system);
    if (list) list.push(talent);
    else talentsBySystem.set(talent.system, [talent]);
  }

  return systems.flatMap((system) =>
    (talentsBySystem.get(system) ?? []).flatMap((talent) =>
      buildTalentPathsForEntry(talent, spheres, sphereIndex, options),
    ),
  );
}
