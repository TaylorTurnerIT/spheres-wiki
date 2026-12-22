interface PlacementScore {
  used: number;
  orthogonalMatches: number;
  diagonalMatches: number;
}

function countMatches(key: string, neighbors: readonly string[]): number {
  let matches = 0;
  for (const neighbor of neighbors) {
    if (neighbor === key) matches += 1;
  }
  return matches;
}

function getNeighborKeys<T>(
  grid: readonly T[],
  getKey: (item: T) => string,
  slot: number,
  cols: number,
): { orthogonal: string[]; diagonal: string[] } {
  const row = Math.floor(slot / cols);
  const col = slot % cols;
  const orthogonal: string[] = [];
  const diagonal: string[] = [];

  if (col > 0) orthogonal.push(getKey(grid[slot - 1]));
  if (row > 0) {
    const above = (row - 1) * cols + col;
    orthogonal.push(getKey(grid[above]));
    if (col > 0) diagonal.push(getKey(grid[above - 1]));
    if (col + 1 < cols) diagonal.push(getKey(grid[above + 1]));
  }

  return { orthogonal, diagonal };
}

function isBetterScore(a: PlacementScore, b: PlacementScore): boolean {
  if (a.used !== b.used) return a.used < b.used;
  if (a.orthogonalMatches !== b.orthogonalMatches) {
    return a.orthogonalMatches < b.orthogonalMatches;
  }
  return a.diagonalMatches < b.diagonalMatches;
}

function scoreCandidate(
  key: string,
  usedCounts: ReadonlyMap<string, number>,
  orthogonal: readonly string[],
  diagonal: readonly string[],
): PlacementScore {
  return {
    used: usedCounts.get(key) ?? 0,
    orthogonalMatches: countMatches(key, orthogonal),
    diagonalMatches: countMatches(key, diagonal),
  };
}

function pickBestCandidate<T>(
  pool: readonly T[],
  getKey: (item: T) => string,
  usedCounts: ReadonlyMap<string, number>,
  orthogonal: readonly string[],
  diagonal: readonly string[],
): T {
  let bestItem = pool[0];
  let bestScore = scoreCandidate(
    getKey(bestItem),
    usedCounts,
    orthogonal,
    diagonal,
  );

  for (let i = 1; i < pool.length; i++) {
    const candidate = pool[i];
    const score = scoreCandidate(
      getKey(candidate),
      usedCounts,
      orthogonal,
      diagonal,
    );
    if (isBetterScore(score, bestScore)) {
      bestItem = candidate;
      bestScore = score;
    }
  }

  return bestItem;
}

/**
 * Fills `totalSlots` grid positions across a `cols`-wide grid without placing
 * identical keys orthogonally or diagonally adjacent whenever enough unique
 * items exist, falling back to least-used for tiny sets.
 */
export function fillAntiAdjacentGrid<T>(
  uniqueItems: readonly T[],
  getKey: (item: T) => string,
  totalSlots = 10,
  cols = 5,
): T[] {
  if (totalSlots <= 0 || uniqueItems.length === 0) return [];
  if (uniqueItems.length >= totalSlots) {
    return uniqueItems.slice(0, totalSlots);
  }
  if (uniqueItems.length === 1) {
    return Array.from({ length: totalSlots }, () => uniqueItems[0]);
  }

  const safeCols = Math.max(1, cols);
  const grid: T[] = [];
  const usedCounts = new Map<string, number>(
    uniqueItems.map((item) => [getKey(item), 0]),
  );

  for (let slot = 0; slot < totalSlots; slot++) {
    const { orthogonal, diagonal } = getNeighborKeys(
      grid,
      getKey,
      slot,
      safeCols,
    );
    const nonNeighbors = uniqueItems.filter((item) => {
      const key = getKey(item);
      return !orthogonal.includes(key) && !diagonal.includes(key);
    });
    const pool = nonNeighbors.length > 0 ? nonNeighbors : uniqueItems;
    const chosen = pickBestCandidate(
      pool,
      getKey,
      usedCounts,
      orthogonal,
      diagonal,
    );
    const chosenKey = getKey(chosen);

    grid.push(chosen);
    usedCounts.set(chosenKey, (usedCounts.get(chosenKey) ?? 0) + 1);
  }

  return grid;
}

/** Return a uniformly shuffled copy of `items` via Fisher-Yates. */
export function shuffleArray<T>(
  items: readonly T[],
  rng: () => number = Math.random,
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const raw = rng();
    const clamped = Number.isFinite(raw)
      ? Math.min(Math.max(raw, 0), 1 - Number.EPSILON)
      : 0;
    const j = Math.floor(clamped * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
