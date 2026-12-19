# Historical replay

**Historical replay · No operational use**. The traveller asks whether they would have left earlier for Delhi airport that winter night. Whiteout offers no travel advice. The outcome is prevailing visibility below 500 m at VIDP exactly two hours later.

## Final winter · Private preview

The [public reproduction guide](../data.md#reproduce-the-published-202526-evaluation) rebuilds the aggregate scorecard from the original IEM query and frozen parameters. The steps in this section use the private saved replay.

The [scorecard](../../reports/scorecard.md) comes from the single completed 2025–26 evaluation. To inspect the existing private bundle on this machine, serve it on loopback and open [the replay](http://127.0.0.1:8040/).

```powershell
uv run --locked --python 3.12 python -m http.server 8040 --bind 127.0.0.1 --directory local/final/replay
```

The opening issue is 28 December 2025 at 23:30 IST. Commit the forecast before revealing the two-hour observation. Try the seeded day, review case and abstention controls. The issue slider accepts arrow keys. Changing issue invalidates the receipt.

Saved mode reads a frozen score from the ledger export. It contains no model scorer. Cedar runs in the browser for each commitment. ReleaseModel and ShowForecast must both allow without diagnostic errors. The decision panel shows the determining policy IDs. On a permitted issue, raise the sandbox support floor above the bin count to see SandboxSupport deny the identical context. The original decision remains intact.

The final run lock is consumed. Preserve it. Use the existing ledger for any recount. The development packages in `local/validated/` and `local/rehearsal/` exercise live model inference and saved mode respectively on earlier data.

The private read-only recount tool (`tools/recount.py`) verifies the protocol, model and freeze hashes and checks the scorecard and replay in temporary storage. It requires the source tree sealed at commit `87d908385ff1546ba64379f14970a03fe2d73586`, plus the original private snapshot, ledger, freeze, Cedar runtime and replay. The strict check accepts exact bytes or a line-ending conversion that reproduces the recorded source digest.

Current `main` includes later release and test changes. The recount rejects that source tree with `Frozen source content differs for tests/browser_cedar.py`. Keep the sealed manifest as the record of the original run. Use the public reproduction command above for current checkouts.

The Phase 6 Windows checkout converted three sources with mixed line endings. The `--verify-mixed-checkout` option is bound to the recorded 2025–26 protocol and accepts only the sealed Git content for those files after CRLF normalization. It prints every file whose original line-ending pattern could not be verified. The numeric evidence, model, policy and runtime still require exact digest matches.

**Avoid the legacy `python -m whiteout recount` command.** It can overwrite the private replay before the policy and scorecard checks finish.

**Keep the full private previews local.** A visitor could read their scores, including withheld ones, and separate observation files. Cedar governs what the interface displays. Raw archive redistribution remains **NOT VERIFIED**.

## Phase 4 development preview

Requires the approved private Phase 2 archive and Phase 3 freeze, a Chromium browser, Node 24 and the locked Python environment. The builder verifies the development snapshots, selected frozen sources and portable model against the local freeze. It does not train or fetch data.

```powershell
uv run --locked --python 3.12 python -m whiteout.replay
uv run --locked --python 3.12 python -m http.server 8040 --bind 127.0.0.1 --directory local/replay
```

Open [the local replay](http://127.0.0.1:8040/). Use the date selector and the slider’s arrow keys to move between issue hours within a day. Times are IST, including targets across midnight. Gaps stay unfilled. A missing issue or missing exact target makes the pair unavailable.

- **Winter night** opens a 28 December 2024 development example. The December 2025 case is outside this package.
- **Random day** uses the lowest SHA-256 of `20261218/YYYY-MM-DD` among eligible non-opening IST dates in the tuning winter. It takes that date’s last eligible issue.
- **Review case** opens the first of up to three ranked false negatives from the tuning winter, excluding abstentions. Rank by increasing probability and then UTC issue time, keeping one per IST date. The explanation follows the reveal.
- **Abstention** opens the first withheld tuning issue.
- **Compare results** reports the two earlier rolling development folds, including false-alert hours, coverage and descriptive day-block intervals for Brier skill. These are separate from the [frozen candidate](FROZEN_CANDIDATE.md). The gate remains AMBIGUOUS.

## Release boundary

Commit runs the frozen scorer and binds the decision to the issue, run, model ID and input digest. The browser requests the exact reading separately on reveal. Reset or seek invalidates the receipt. Gaps and subsequent data never enter an earlier prediction. The historical receipt enforces sequencing within the app. Anyone inspecting a static build can read its assets, including the example selections.

The Phase 4 package has no Cedar authorizer. All individual scores stay withheld. Use the Phase 5 packages above for real permits and denials.

Keep `local/replay/` private. This build includes full development scrubbing and per-issue files. Redistribution rights are **NOT VERIFIED**. No part of this directory is approved for hosting or Git. See [data notes](../data.md) for the IEM archive and prior exploration.

## Private research checks

Run the [fresh-clone suite](../../README.md#test-a-fresh-clone) for the public build. With the private packages already built, the commands below also check full-winter browser parity, development replay against the Phase 1 receipt, and Cedar receipts in both inference and saved mode. The legacy browser tests report explicit skips for absent private packages.

```powershell
$env:WHITEOUT_SAVED='1'
uv run --locked --python 3.12 --with playwright==1.66.0 pytest -q -rs tests/test_policy.py tests/browser_replay.py tests/browser_cedar.py
```

The original gate spike lives in the ignored `.planning/` research directory.

The interface uses native HTML controls and SVG. Development and review were assisted by OpenAI Codex.
