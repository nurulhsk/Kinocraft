# PulseCut-owned contextual editorial ranker v0.2

Original hand-curated editing text only, no imported media, pretrained weights, third-party model or network. Three zero-initialized multinomial logistic heads fit by deterministic full-batch gradient descent for 240 epochs. Train-only Unicode word/character features and explicit semantic safeguards; previous-context features only, never future text. This is a small local classifier, not an LLM or a video renderer.

## Reproduce the fit and qualification
Node 24 (native TypeScript import is used for the shared lexical safeguards), no packages: `node train.mjs` writes dataset, weights and evaluation. Training reads corpus.tsv only. The 27 old test examples remain untouched; validation alone calibrates temperature and confidence threshold. Preserve the frozen v0.2 weights SHA-256 before revealing independentHoldoutV02.jsonl. To reproduce the independent qualification without retraining, run `node qualifyIndependentV02.mjs file:///path/to/exact/v0.1/model/editorialRanker.mjs` against the original model from GitHub main commit 75ad180683b755ce320931ab36a424cb3869460a. The predeclared gate compares raw and selective hybrid accuracy with both stronger deterministic rules and the original ranker; do not tune on this holdout. `node test.mjs` verifies runtime acceptance and writes runtime-gate-evaluation.json.

279 original corpus examples across 95 group-disjoint projects: 177 train, 75 validation, 27 legacy test. 168 new authored rows, including separately authored Hindi groups; context and hard negatives focus on actual scene objects, incidental versus literal chart values, authorized evidence, action versus stationary shots and pace cues not based solely on duration. No data from the separate 36-case independent post-fit holdout entered training. All labels are authored editorial intentions, not independent human labels or real rendered video ground truth.

Frozen model: pulsecut-owned-linear-v0.2-ffd6a20787cb. 2,882 features, file SHA-256 b28b77ae0f9b3cf52fc67549d02684d63d0d241266227c6a9ff764d7bd7b816f (~725 KiB). Old test raw top-one route 23/27, motion 25/27, pace 25/27 (v0.1: 25/27, 23/27, 26/27 respectively). Prior test is not a new evaluation.

A separate agent authored and froze 36 new topic-group examples (12 each language) before the model was fitted; the author did not inspect our training rows or predictions. After weight/threshold freeze the predeclared qualification measured:
- Route hybrid 22/36 vs strong deterministic baseline 20/36 and prior hybrid 19/36. Three repaired baseline mistakes, one new mistake, no language degraded relative to strong baseline: **qualified as a preference among actual valid candidate routes**.
- Pace hybrid 29/36 vs baseline 27/36 and prior 26/36; three repaired mistakes, one new mistake, no language degraded: **qualified for bounded entrance pacing only**.
- Motion hybrid 18/36 vs baseline 17/36; two new mistakes and the Bengali group degraded. **Not qualified; advisory only**.

Absolute route and motion quality is still low (22/36 and 19/36 raw on independent cases), and selective confidence does not establish real-world calibration; the gate is a small relative preference qualification, not a guarantee. Native literal visual evidence, protected layers, authored timing and actual engine capability take priority. No changes to camera motion, source media, caption text, or existing native keyframes. Pace changes only bounded entrance duration for simple editable generated layers. Unknown, invalid or unavailable candidates fall back to deterministic rules. No Qwen invocation or network request is required. The user may separately select existing optional Qwen mode; it is not the default. Further motion-specialist training must use a fresh independent holdout, never reuse the above as independent evidence after diagnosing it.

## Motion specialist v0.3 (experimental)
A separate first-party zero-initialized multinomial head adds 54 training and
18 validation examples (English, Bengali, Hindi), preserving original
route/pace weights. The 231 training / 93 validation rows exclude the previous
blind challenges. The candidate-type and route-aware inference has conservative
validation-only per-label acceptance thresholds. The independent qualification
script requires exact candidateType schema, distinct group/text identities,
at least two wins and no changed-decision losses for each promoted label,
and no language regression. The initial 45-case route-only evaluation omitted
candidate type due to schema mismatch; archived as motionRouteOnly* and not
valid evidence for candidate-conditioned promotion. The replacement independent
gate is separate and does not retrain weights.

Production motion execution remains deliberately scoped. Existing manual,
locked, native motion, environment/background and linked layers are protected.
Explicit unambiguous directional action on a single named editable foreground
object creates four clip-relative keys with smooth movement, stage bounds,
a settled hold and no camera or other-object movement. Ambiguous, negated,
unsupported anatomy, or short clips never receive fabricated tracks. The
caption-derived cue is approximate, not speech-word alignment. The fitted head's
classification can be surfaced as intent, but only verified execution is
credited to runtime; no general language or animation parity is claimed.

The correctly typed second blind gate on frozen weights scored 32/45 hybrid
vs 29/45 strong baseline, 23/45 v0.2 raw, 15/45 v0.1 raw; v0.3 raw was 27/45.
Only action qualified: 10 accepted, 9 correct, 3 changed wins, 0 changed losses.
Hindi improved by 3 while English and Bengali were unchanged. The still head
was not qualified (24 accepted, only 9 correct). These modest synthetic editorial
classification gains do not establish general professional video quality.
