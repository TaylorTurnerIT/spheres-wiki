# Migration artifacts

The 26 feat-summary scratch files (17 under `src/content/` and 9 at the
repository root, originally added in commit `a9cd3d3b4`) were removed because no
runtime code, Astro collection, migration script, or audit referenced them.

## Removed feat-summary scratch files

- `src/content/batch1.json`, `src/content/batch1_lean.json`, and
  `src/content/current_batch.json`
- `src/content/{count_missing,extract_batch,extract_feats,extract_feats_lean,inject_batch,process_feats,summarize,test_agent,test_agy,test_prompt,test_sdk}.py`
- `src/content/spheres-of-guile/process_summaries.py`
- `src/content/ultimate-spheres-of-power/power/feats/{process_el,process_feats}.py`
- `__pycache__/process_feats.cpython-314.pyc`, `codex.log`, `process_feats.py`,
  `remaining_feats{,2,3,_claude}.txt`, `split_and_run.sh`, and `test_agy.py`
  at the repository root

## Durable records and removal rule

Before removing an artifact, identify its owner and replacement source, confirm
that no migration script or audit references it, and preserve any needed source
manifest in the sibling migration project. The identity report at
`docs/identity-collision-report.json` remains the durable machine-readable record
for the duplicate-id decision; it contains no absolute filesystem paths.
