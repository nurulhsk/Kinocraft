# KinoCraft Master Build Directive
## A local-first production studio for automated, graphics-first explainers

**Document status:** Development directive and source audit. This is not a production certification.  
**Repository:** [nurulhsk/Kinocraft](https://github.com/nurulhsk/Kinocraft), private. This is not KinoCat or ALPRO.  
**Baseline:** [main at 398c7990](https://github.com/nurulhsk/Kinocraft/tree/398c7990a59743d1fd34ab40231b4fa3b52e2ea9)  
**Development candidate:** [release/p14-candidate at 98ec7c3c](https://github.com/nurulhsk/Kinocraft/tree/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0)  
**Operating rule:** No merge, deployment, external API charge, or transmission of user media without explicit authorization.


**Implementation companions:** [Scene Blueprint Contract](SCENE_BLUEPRINT_CONTRACT.md) · [KCF-000 verification evidence](KCF-000-BASELINE-EVIDENCE.md)

---

## 1. Product brief

KinoCraft turns a script, narration or timed subtitles into **a publish-ready rendered visual explainer and a fully editable project**. Its primary model is the Claude Code + Remotion/FFmpeg workflow: direct and create bespoke visuals for the narration, compose them at precise frames, and finish the video automatically. This describes the creative and engineering workflow, not a required Claude account, paid API, or replacement for existing engines. Documentary footage is an optional evidence or context layer, not the default source of pictures.

```text
Script / recorded narration / SRT
  → timed meaning beats and a visual idea for each beat
  → original layouts, editable objects and coordinated motion
  → narration, music, Foley, captions, transitions and finishing
  → automated QC, local render and decoded output checks
  → publish-ready video + fully editable project
```

### Product rules

1. **Graphics first, not interchangeable cards.** Build the visual action that explains each idea, using original diagrams, causal animation, charts, maps or layered illustration as appropriate. Objects enter, transform, interact and exit on independent timelines. Reuse primitives and style rules, not the same staging with new words and colors.
2. **Many coherent styles.** Offer distinct layout, typography, visual texture and motion grammars. Vary composition across beats while maintaining continuity inside a video. Keep captions readable without turning narration into slideshow headlines.
3. **Complete production by default.** Automatically choose the number, identity and order of layers and objects for each scene, decide their entrance/exit animations, transitions and color grade, make the audio/video editorial decisions, finish sound and captions, check the result, and render. Draft/preview is useful for review, not the standard deliverable. Return a playable master and an editable project with assets, keyframes, timing and decisions. Human review is optional; the creator can replace a single image or object, or adjust any grade, animation or transition without regenerating the scene. The creator personally clicks Download for the video and project. Never post or upload automatically.
4. **Narration leads.** Preserve supplied audio bytes and timing. Script-only jobs can use an approved local narration voice where configured; otherwise request narration or an explicitly silent job rather than pretend sound is finished. Hold through a breath where the idea continues.
5. **Footage is optional and evidence must be honest.** Only insert footage that serves the beat, at an exact source range. Label evidence, illustration and reconstruction separately and flag missing or unresolved rights material. A missing optional shot need not stop an otherwise complete original graphic.
6. **Offline and editable by default.** No required API key or dedicated GPU. Use approved, checksum-pinned local models only and never silently fall back to an external provider. Timing, geometry, assets, sound, captions and effects remain native editable data. Keep manual editing intact. Stabilize the desktop-sized local web workflow before widening platform scope.

### Example storyboard: “Why cities flood after heavy rain”

| Beat | Original visual action | Alternative style |
| --- | --- | --- |
| 0–5 s: Rain reaches two surfaces | Split-section illustration: droplets enter independently; one side darkens as water infiltrates soil, the other accumulates moving surface arrows. | Blueprint cutaway with motion traced along drainage lines, not the same split-screen recolored. |
| 5–12 s: Runoff reaches a drain faster than it can enter | Follow a single moving stream through a top-down street diagram. A drain intake stays fixed; flow markers queue as the waterline rises. | Editorial collage of moving cut-paper street blocks and a close-up symbolic bottleneck. |
| 12–20 s: A rain garden delays and absorbs runoff | Camera carries forward the waterline motif; a street tile transforms into a planted basin, arrows branch into soil, and the remaining surface flow exits. | Scientific cross-section with separated labels and staged activation of each soil layer. |

Use conceptual labels and no invented measurements. Optional documentary video of a verified rain garden can illustrate the last beat, but the finished explainer must work without it.

---

## 2. What exists, and how to interpret it

| Area | What the source shows | Readiness |
| --- | --- | --- |
| Editor baseline | React/Vite scene editing, AssetDock, uploaded assets and voiceover persistence, project history, and audio/foley assistance on main. | Existing implementation; major workflows need current end-to-end verification. |
| PulseCut direction | Main has transcription and scene-directing API routes; its Gemini path calls an external service and is not the offline target. The candidate has separate production, security and Director contracts. | Architecture has moved forward on the candidate; don't claim autonomous quality from route names alone. |
| Storage | Main stores browser projects/favorites in localStorage and uploaded blobs/assets in IndexedDB. Candidate has checkpoint/recovery work. | Must verify migration, broken assets and interrupted saves before a release. Local storage is not backup or cross-device sync. |
| Rendering | Main offers browser WebM/PNG. Candidate adds local FFmpeg MP4/WebM, real-file regression commands, graphics and resource controls. | Code and scripts are present on the candidate; inspect release evidence rather than describing candidate capabilities as absent from main. |
| Release qualification | Candidate declares `verify`, `test:security`, render safety and `verify:release` commands; it also has a Linux/Windows release workflow targeting Node 24. | A release-candidate branch or passing synthetic tests is not production qualification. See the audit note at the end of this document. |

**Working assessment:** This is already beyond a proof-of-concept editor. Treat it as a **release candidate under verification**, not production-ready for unattended end-to-end production. The important remaining proof is a repeatable narration-to-finished-explainer workflow with original editable motion and trustworthy optional evidence, followed by long-job recovery and output checks. Do not estimate a completion percentage from commit count or numbers of UI controls.

---

## 3. Start with the correct Git branch and build commands

The candidate contains the most complete development path examined (98 commits ahead and none behind main at audit time). Do not fork the less advanced main by accident. Confirm its intended base with the release owner before merging anything. Preserve both histories.

```sh
git clone https://github.com/nurulhsk/Kinocraft.git
cd Kinocraft
git fetch origin
git switch -c work/kcf-000-baseline 98ec7c3c289af3727f65bfd984ccd7c57d05d5c0
git rev-parse HEAD
git status --short
node --version
npm --version
```

- Authenticate to the private repo with an existing authorized Git account. Never paste tokens into commands or commit them.
- Use Node 24 to match the candidate release workflow, and pin its exact tested patch version plus npm version in KCF-000. Vite 8 imposes a minimum Node version; do not assume an older Node install from another project is valid. See [Vite's Node requirements](https://vite.dev/guide/).
- Old main uses `bun.lock`; the candidate adds an npm lockfile and uses `npm ci`. Follow the candidate lock and workflow; do not regenerate locks or mix installs across branches. [npm ci documentation](https://docs.npmjs.com/cli/commands/npm-ci).
- Package-manager installation may fetch dependencies. Offline product use is a separate requirement: app launch, editing and supported local jobs must not send media out. Any offline bootstrap pack must have an integrity manifest and documented notices.

### Candidate commands already defined in package.json

```sh
npm ci
npm run lint
npm test
npm run build
npm run dev
```

`npm run dev` runs the Express/TypeScript entry point, with the app's server features. Vite preview alone is not a test of backend automation. Read the terminal for its listening address; use loopback for local checks. Before any public-facing launch, verify authentication, request limits and the offline network boundary.

**Renderer and full verification, in an isolated development environment:**

```sh
npm run install:renderer
npm run test:pulsecut-director
npm run test:recovery
npm run test:security
npm run test:render-safety
npm run test:export
npm run verify
npm run start:production
npm run verify:release
```

- `install:renderer` provisions Playwright Chromium. Do this before offline renderer qualification; do not fetch browser/model binaries mid-project.
- Check the pinned `scripts/verify-release.mjs`, workflow and test fixture arguments before invoking release verification. Obtain any approved local FFmpeg/FFprobe and check the actual codec list; never substitute a random binary or assume every encoder is available. Be clear whether a run uses software or hardware rendering.
- Run `start:production` in a separate terminal **after** build and only for local/manual production-mode smoke. Neither it nor any test command is permission to deploy or publish.
- Only the candidate defines the full suite above. Main is not expected to support commands it does not define.
- New test commands in the roadmap below are **to be created**, not commands that work today.

---

## 4. System boundaries and data contracts

Keep the existing React editor, Express bridge and working engines. Introduce one shared, versioned production contract rather than new copies of timeline, sound and export logic in each panel.

| Component | Responsibility and output |
| --- | --- |
| Project store | Versioned, migratable project; stable IDs; save/reopen; recovery generations; no storage of large binary blobs inside editor-state JSON. |
| AssetVault | Content-hash registry of originals, proxies and thumbnails. Source ID, duration/rational timebase, tracks, aspect, rights, attribution, capture date, transcript/OCR, and analysis versions. Relink never rewrites cuts. |
| Local jobs | Bounded, cancellable queue for indexing, transcription, editable composition and rendering. Resume eligible jobs after interruption; stages report actual completed work, not invented progress. Keep list/edit UI responsive during jobs. |
| Beat planner | Source narration timestamps → semantic beats, hierarchy, notes, pause/hold and cut proposals. SRT is a usable fallback, not a requirement. Keep user transcript edits separate from engine output. |
| Evidence Router | Retrieve candidates from descriptions, sampled frames, OCR, ASR, motion and action, then rerank against beat intent and neighbor context. Return exact source in/out, candidate rationale, evidence frame, model/version and confidence. |
| Composition compiler | Convert beat-specific scene blueprints into native editable timeline/layer data. Media, graphics, motion, captions and audio must remain independent, with one-step undo per applied batch. |
| Review/finishing | Compare alternatives, lock a beat/track, replace an excerpt without retiming the whole project, distinguish editorial illustration from factual evidence, and block invalid output rather than hiding failures. |
| Export | Same decision/timing data as preview. Finalize atomically after verifying container, codec, dimensions, timestamps, stream presence and representative decoded frames. Incomplete outputs remain temporary. |

**Core types to define before automation work:**

```text
SourceAsset  → assetId, contentHash, sourceTimebase, roles, rights/attribution
MeaningBeat  → beatId, narrationRange, intent, entities/actions, pausePolicy
Candidate    → assetId, sourceRange, evidence[], alternatives, matchScore, reason
Decision     → approve | replace | hold | gap; version; locked; provenance
SceneDesign  → beatId, visual intent, spatial hierarchy, style grammar, object tracks, transition
Delivery     → project revision, render profile, master path, readback/QC manifest
Layer        → id, range, sourceRef, editable parameters and keyframes
JobRecord    → stage, progress facts, checkpoint, model/toolchain IDs, errors
```

Time values must not accumulate floating-point rounding across scenes. Use integer frame/sample positions or rational timestamps at boundaries. Cache keys include source content hash, exact in/out, model checksum, preprocessing version and parameters. Changing one beat invalidates only its dependencies. Commit reviewed changes atomically against the project revision; reject stale results and leave the existing edit intact.

### Distinguishing capabilities

- **Original animated scene design:** connect each visual action to a story beat; render the same versioned scene blueprint in preview and export.
- **Optional evidence selection:** every suggested shot can show why it matches, the frame used as evidence, where it begins and ends, and alternatives. Low-confidence or near-tied results become *gaps* by default; the creator can manually fill them.
- **Narration-locked editable project:** the timeline holds through breath, preserves timing, and creates editable camera motion for stills. Replacing one shot never regenerates the narration or discards user-edited layers.
- **Review before render:** show weak matches, repeated footage, cut-off captions, bad crops, missing assets, mixed evidence types and unknown rights. An exportable decision manifest lets a second editor reopen the same draft without re-running AI.

---

### 4.1 PulseCut owns engine coordination and verification

**Product decision (18 December 2026):** PulseCut is the single automated production coordinator. The creator supplies narration, script or SRT and may choose a treatment; no developer or chatbot should have to direct individual scenes. Keep the existing PulseCut entry point and dependency-aware executor. Do not build a competing director. The list below reflects the 19 registered capabilities at the audited candidate, not 19 independent product surfaces or 19 working automatic integrations. Treat observed integration, narrow invocation, manual-only use and proposed behavior separately.

**Final editorial authority: PulseCut is the top-level chief editor.** It carries the highest level of whole-project decision-making: interpret the creator's objective, hold the story and rhythm across all scenes, choose which engine owns each job, set priorities, timing and constraints, and decide what to keep, withhold or send back for another pass. Specialist engines make their own best local decisions and return editable, evidence-backed alternatives. PulseCut compares their combined results against the full video, arbitrates conflicts, can choose a quieter or simpler solution than any one specialist proposed, and requests bounded revisions without overwriting creator locks or edits. Its judgment is evaluated on actual rendered scenes and audio, not on how many tasks it dispatched. Creator approval, rights constraints and publishing authority remain above automated editorial decisions.

**Chief-editor acceptance test:** Feed conflicting specialist proposals from the real production path (for example, a camera move that obscures an evidence label, or a Foley cue that competes with narration). Verify that PulseCut makes and records the final choice, preserves required information and creator constraints, revises only the affected layers or cues, and produces a better or deliberately simpler preview and export without a developer directing individual shots.

PulseCut should create one versioned, editable production plan with stable scene and layer IDs and exact narration timing. Each callable capability declares accepted inputs, limits, editable outputs, prerequisites, render path, failure behavior and proof. Pass typed data and local asset IDs between capabilities through the existing stage graph, not arbitrary engine-to-engine calls, executable payloads, URLs or paths. Run only what the current beat needs. Preserve provenance, existing edits and one reversible application per affected scope. If a prerequisite is missing or meaning uncertain, mark that beat for review; do not add an unrelated illustration, fabricate evidence, or silently clear an existing layer. No paid service or user-media transmission without explicit authorization.

| Engine or capability | Known PulseCut connection | Target job, boundaries and handoff | Improvement and acceptance proof |
| --- | --- | --- | --- |
| AssetVault | Integrated selection, separate search index | Give PulseCut licensed local assets and metadata for SceneBuilder or Documentary Studio. Do not invent assets, rights or matches. | Content indexing, provenance and relink by stable identity; accept a relevant fixture, reject an unrelated one, reopen after relink without retiming. |
| Vector Forge | Manual construction plus narrow narrated-device examples; no general callable drawing interface verified | Take structured subject, state and layout requirements from PulseCut; send editable vector objects to SceneBuilder and Motion Composer. Does not decide narration or bake layers. | Support multiple topics and independent object labels, paths and motion anchors; test automatic construction, unsupported-case review, single-part editing and reopen. |
| VectorMotion | Narrow named template route | Render animated vector layers supplied by Vector Forge, SceneBuilder or the catalog under PulseCut timing. Do not make up subject geometry or repeat one motion for every scene. | Add editable, time-specific motion with stable layer links; compare enter, transform and exit frames in preview and export. |
| SceneBuilder | Narrow named template route | Assemble local AssetVault, Vector Forge and other graphics as editable layers. Send a coherent scene to Motion Composer. Do not choose facts or burn in a composite. | Add content-specific 16:9 and 9:16 layout, safe areas and independent elements; changing one object must leave timing and other layers unchanged. |
| DataMotion | Narrow explicit comparison | Build editable charts from supplied values, labels and units; give charts to SceneBuilder and Motion Composer. Never infer missing numbers or units from narration. | Handle different scales, axes and chart grammar; verify exact plotted values and reject incompatible units or insufficient data. |
| GeoMotion | Narrow explicit country routes | Build map layers from verified place IDs and coordinates; share measurement styles with DataMotion. Never guess disputed boundaries or ambiguous place names. | Test exact route and label positions, viewport fitting and missing or ambiguous place review. |
| Motion Composer | Partial, selected presets | Give all editable layers a single enter, hold, transform and exit timeline; consume scene anchors, camera and permitted procedural offsets. Do not overwrite explicit keyframes. | Make independent tracks, stable interpolation, cancellation and retiming deterministic; verify frame parity and unrelated edits survive. |
| CameraMotion | Partial, restricted plans | Plan the view of already composed objects using scene focus and safe areas; pass a camera pose to DepthMotion and the renderer. Do not hide evidence, text or captions. | Verify framing, continuity and small movements on tall and wide outputs, including static fallback when a move is not justified. |
| DepthMotion | No direct route in registry | Add bounded editable parallax from explicit depth and CameraMotion pose. Never infer depth or bake camera and object motion together silently. | Verify near/far offsets, small-screen limits and invariant unmarked layers. |
| PhysicsMotion | No direct route in registry | Give opted-in objects bounded, seeded physical offsets to be composed with author motion. Do not move captions, fixed labels or linked evidence without a rule. | Verify repeatable poses and clamping at exact frames; hand-authored position remains editable. |
| ParticleForge | No direct route in registry | Supply editable seeded particles for a narrated phenomenon or a motivated treatment. Do not substitute decoration for evidence or obscure content. | Cap particles and their lifetime; validate deterministic scrubbing, disable/undo and low-memory rendering. |
| Editorial Studio | Narrow, attribution through Documentary renderer | Own attributed callouts, quotes and evidence graphics; receive only verified assets or explicit text from PulseCut. Do not invent citations or context. | Share one data contract and renderer with Documentary Studio; verify attribution, handoff and preservation of original content on reopen. |
| Documentary Studio | Narrow, delegates editorial kinds | Own evidence-led presentation and receive actual AssetVault records and editorial graphics. Do not imply that reconstructed visuals are real footage. | Merge duplicate editorial and documentary rendering paths first; old selectors and projects must still produce matching evidence and attribution. |
| Caption Studio | Existing separate caption path | Consume source transcript or SRT and return editable, accurately timed captions and safe-area metadata. Do not use captions as a substitute for an explanatory scene. | Test original words, subtitle timing, line breaks, overrides, and captions through preview and export. |
| TypeMotion | No direct route in registry | Animate opted-in title or callout layers using Motion Composer; take text, layout and voice emphasis, not authority over caption timing. | Test editable words, local-font fallback, RTL or complex shaping when available, readability and persistence. |
| ChromaCraft | No direct route in registry | Apply an editable scene or project look after composition, before final output. Do not alter source media or recolor evidence in a way that changes its meaning. | Preserve source identity and evidence legibility; verify look overrides, color space, undo and matching output frames. |
| VoxScore | Existing separate music path | Use narration and approved music to propose a music bed and ducking envelope. Hand stems and cues to AudioMaster; do not reinterpret narration or guarantee unverified rights. | Check music-off behavior, pauses, speech clarity and deterministic gain automation. |
| KinetiFoley | Integrated optional scoring | Add editable sound cues tied to real scene motion and reserved audio windows; send cues to AudioMaster. Do not add sound merely because a scene exists. | Test exact cue timing, mute, overlapping cue arbitration and independent user edits. |
| AudioMaster | Existing separate mixing path | Mix narration, VoxScore and KinetiFoley stems with independent levels, fades and loudness targets. Do not alter raw sources or flatten editable tracks. | Compare rendered samples with preview, test clipping limits and prove muting one stem does not change timing of the others. |

**Cross-engine order.** PulseCut owns narration segmentation and timing. AssetVault and fact inputs feed Vector Forge, DataMotion, GeoMotion, or editorial graphics as appropriate. Those outputs feed SceneBuilder, then Motion Composer and the relevant camera/depth/physics/particle stages. TypeMotion operates on editable layers; Caption Studio separately preserves the narration clock. ChromaCraft adjusts the finished picture. VoxScore and KinetiFoley produce independent stems and cue plans for AudioMaster. The renderer consumes the same edit state, timing and audio plan used during preview. Each stage records whether it rendered, was not needed, or needs review. No stage should run merely to increase the engine count.

**Consolidation order, without losing existing capabilities.**

1. **First actual merge: Documentary Studio + Editorial Studio.** Expose one documentary/editorial domain to PulseCut and unify duplicate evidence/callout renderer ownership; Documentary already delegates editorial kinds. Preserve both old controls, entry identifiers and project payloads through compatibility adapters until existing-project render parity is proven. Never add a second copy of the same renderer behind a new label.
2. **Do not merge VoxScore, KinetiFoley or AudioMaster.** VoxScore owns the continuous music bed, voice-reactive ducking and return. KinetiFoley owns discrete cues, exact scene/event timing and reservation/de-duplication. AudioMaster combines separately editable voice, music and Foley stems and must share the ducking budget with VoxScore rather than attenuate music twice. PulseCut may pass them a common clock, intent and stem/cue contract. Any unified Audio Studio UI is a navigation proposal only, not permission to merge implementation or remove existing controls. Before any UI consolidation, verify independent mute/edit, music gain through speech and pauses, Foley cue timestamps through cuts/seeks, preservation of current settings, and matching preview and decoded export samples.
3. **Second actual merge: CameraMotion + DepthMotion.** Expose one Camera & Depth engine to PulseCut: compute one camera pose and derive editable per-layer parallax from it. Preserve existing CameraMotion and DepthMotion settings, saved IDs, controls, parent-layer inheritance, and preview/export transform order through compatibility adapters. Keep Motion Composer, PhysicsMotion, ParticleForge and VectorMotion independently editable; one Motion Studio navigation surface and shared frame clock do not imply merging those engines.
4. **No other implementation mergers approved in this pass.** DataMotion and GeoMotion may share a Data & Maps entry, CSV parsing and common validation utilities; preserve separate quantitative and geographic models, rendering and controls. Vector Forge authors editable art, VectorMotion animates it and SceneBuilder provides composition; their jobs are distinct. Caption Studio owns transcript timing and TypeMotion owns decorative typography. AssetVault and ChromaCraft retain their own data/processing ownership. A shared studio or routing catalog is not permission to delete or merge an engine.

Add compatible translators and regression fixtures before retiring redundant routes. Do not remove or hide existing controls just to reduce the count. Update the inventory after actual migrations and tests, not when adding a wrapper.

#### Production-quality mandate for every engine

Each engine or preserved capability must become advanced and useful in its own right, not just an inventory entry or a button PulseCut can call. Merging a register entry, a shared workspace, or a routing adapter never lowers this bar. For each of the 19 capabilities listed above, track separate evidence of (1) standalone professional behavior at its real entry point, (2) correct typed integration, and (3) the same result in the finished video. Ship only the scope actually demonstrated. “Most advanced” is the ambition, not a claim of superiority without comparative evidence.

**Intelligence means context-aware judgment.** Within an engine's responsibilities, it should understand the purpose of the current beat, accept explicit timing and constraints, choose among genuinely distinct treatments where appropriate, inspect its result, and know when not to act. Use deterministic rules when they solve the job well; add a licensed local model only if it demonstrably improves the result. Never invent facts, map data, music rights or visual evidence. A weak match must surface as a specific review item rather than an arbitrary substitute.

**Human touch is a quality bar, not a manual step.** The automatic result should feel intentionally designed: meaningful staging rather than repeating the same composition, believable timing and holds through breath, readable type, restrained emphasis, coherent color, event-matched sound and room for silence. Maintain visual continuity across a sequence without making every scene look alike. A creator may refine a single layer, keyframe, font, cue, grade or shot without regenerating unrelated work. The job must still produce its first draft with no developer or assistant choosing each shot.

**Autonomous decision authority is mandatory.** A creative engine must make its own editorial choices inside its assigned job, not wait for a developer or the creator to prescribe the effect, layout, object, movement, color or sound for every beat. Given PulseCut's intent, constraints and neighboring shots, it should generate or consider materially distinct valid options, including keeping the current result or doing nothing, compare them for whether they communicate the idea, fit the timing and treatment, and improve the edit, and choose one. Inspect the resulting frames or sound against that intent; if the result is weaker than a valid alternative, revise within a bounded retry budget. Record the choice and a short reason plus uncertainty in the editable plan. PulseCut resolves conflicts between choices (e.g., text readability against camera motion, or sound effects against narration), while engines retain authority for their own decisions. Do not force creative choices on utility stages such as asset verification: those decide appropriately by evidence. No invented fact, rights claim or unapproved external action is authorized by creative autonomy.

**Proof of independent judgment.** Starting from narration and optional project-wide style only, change the content or surrounding shots without selecting an effect manually. Verify that the engine makes an appropriate different choice (or intentionally keeps the same one), can reject a weaker candidate, and preserves existing user edits and the option to override its choice. Assess helpfulness, readability, continuity and storytelling rhythm on actual rendered scenes; a lucky single result, static template, or hidden developer prompt is not proof. Uncertain or non-improving choices are explicit review items, not fabricated successful edits.

**Independent sign-off.** Use the individual proof in the engine table plus at least one supported fixture, one failure or no-op case, and a representative edit plus re-open test. For creative decisions, inspect multiple unrelated topics and two materially different coherent treatments, compare actual frames and audio against the existing baseline, and assess meaning fit, legibility, pacing, continuity and repetition. For infrastructure engines, judge reliability, determinism, reversible edits and absence of silent failure rather than demanding an AI model. Report actual measured results separately from proposal and unverified scope.

#### Engine-to-engine handoff map

**Required topology:** PulseCut has a direct, typed request/response contract with every registered capability, through the two consolidated domains where appropriate. All engines share a production plan and use its versioned outputs, so any later stage can consume appropriate earlier output. Do not implement nineteen mutually coupled modules or invoke all engines for every beat. For each handoff record the source capability and version, stable scene/layer ID, exact timebase and span, input provenance, owned editable output, and whether it is applied, not needed or needs review. Explicit request or approved deterministic plan only; reject unknown commands, invalid units and cycles. Changes to one output invalidate only downstream consumers. A review pass may propose a new plan version, not recursively mutate an already-running stage.

| Typed handoff | Producer → consumer | Rule |
| --- | --- | --- |
| Asset reference and provenance | AssetVault → Vector Forge, SceneBuilder, Documentary Studio, VoxScore or KinetiFoley | Local IDs and documented rights only; no undisclosed Internet lookup or invention. |
| Editable visual objects | Vector Forge or approved VectorMotion templates → SceneBuilder → Motion Composer | Keep individual paths, layer IDs and human overrides; template motion has a single declared owner. |
| Fact graphics and caption anchors | DataMotion and GeoMotion → SceneBuilder or Documentary Studio; Caption Studio → SceneBuilder and exporter | Charts and maps remain separate; captions supply lettering and safe areas, never substituted for a visual explanation. |
| Evidence and typography | Documentary Studio (including Editorial capability) and TypeMotion → SceneBuilder / Motion Composer | Attribution stays on the evidence object; decorative title animation cannot change protected caption timing. |
| Object poses, view, and procedural overlays | Motion Composer, PhysicsMotion and ParticleForge → compositor; Camera & Depth → compositor and safe-area checks | Keep explicit keyframes and deterministic seeds; camera-relative parallax follows camera, and physics never overwrites protected properties. |
| Finishing | Composed image → ChromaCraft → renderer, scopes or export | Same graded render graph in preview and export; independent overrides with no source changes. |
| Independent audio stems | Narration clock → VoxScore and KinetiFoley → AudioMaster → preview/export | Music, cue scheduling and mixing remain separate. Preserve mute/solo, Cue IDs and speech-aware gain without double ducking. |

Before either approved merge ships, open existing saved projects with both old identifiers; verify control access, keyboard/undo, editable parameters, preview-frame and decoded output equivalence. For Camera & Depth include normal depth, near/far layers, inherited depth under a parent, static framing and portrait output. The original 19 capability responsibilities remain the accountability list; two approved mergers reduce routing duplication, not the number of things users can do.

**End-to-end gate.** Starting from the real PulseCut upload-and-build entry, without hand-selecting visuals, use at least three materially different non-private narration fixtures: a process, a numeric comparison with supplied data, and an attributed documentary beat. Include one unsupported beat and confirm it is marked, not fabricated. Inspect the editable track and actual decoded frames, verify no timing drift or loss of user edits, check sound and captions, and run preview/export and old-project reopen comparisons. Use one versioned stage graph and benchmark the work under the master document's existing memory and 60 fps output targets. Do not call the product studio-ready from adapter unit tests alone.

### 4.2 Per-engine professional delivery contracts

Use these as implementation and verification requirements, not assertions that the candidate already meets them. PulseCut remains the sole chief editor and assigns jobs against the timeline. Each creative capability chooses the best answer within its brief, including a restrained or no-op choice, records why, and can decline unsafe or unsupported work. All contracts inherit the local-only asset and rendering policy, editability, stable IDs, resource limits, and creator locks in this directive. The two approved consolidation pairs retain these responsibilities as named sub-capabilities. Do not remove a tool, merge unrelated algorithms, or treat a wrapper as completed functionality.

#### 0. PulseCut — chief editor and production coordinator
- **Owns:** The creator's brief, transcript/beat timing, story, target style and pace, assignment, editorial quality, revision and final cut. Decide which engines matter for each beat, which result or no-op supports the story best, and which conflict needs revision. Inspect and finish the whole cut with no per-shot instructions from the user.
- **Hands off:** Versioned, scoped jobs and exact time ranges; receives distinct options, costs, evidence and editable deltas. Keeps decisions inspectable and final output editable. Cannot fabricate facts or give publication consent.
- **Pass:** Starting with local narration only, route a process, contrast and quiet beat appropriately; fix a competing cue or obscured label autonomously, then deliver a playable master and editable project with no required manual repairs.

#### 1. AssetVault — trusted local asset management
- **Owns:** Import, indexing, rights and attribution records, proxies, deduplication, and exact relinking. When asked for evidence, rank approved assets by depicted subject/action, not filename alone. Return usable source ranges and reasons, or no match.
- **Boundary and pass:** Never retrieve web media during production, confuse generated art with evidence, or block an original illustration because the vault is empty. Judge known positives, unrelated material and wrong rights; after relink the source span and project timing must be identical.

#### 2. Vector Forge — original editable illustrations
- **Owns:** Turn a local structured request (subject, state, relation, style, viewport) into distinct editable shapes and meaningful grouping. Decide silhouette, geometry and visual hierarchy to explain the idea with the fewest necessary layers; expose movable parts and anchors.
- **Boundary and pass:** No external image retrieval, fake evidence, invented diagram labels, or flattening editable parts to a screenshot. Generate unrelated process and comparison drawings with no image input; change one path, reopen and verify unaffected parts and timing.

#### 3. VectorMotion — motion of vector artwork
- **Owns:** Decide when to draw on, reveal, hold, transform or leave an authored vector still. Link animation to stable object IDs and narration anchors; adapt motion without replacing artwork or undoing explicit keyframes.
- **Boundary and pass:** Must not be the source of diagram facts or force animation on every layer. Verify visible states before, on and after an action, a valid still hold and matching scrub/export pixels.

#### 4. SceneBuilder — composition and staging
- **Owns:** Decide placement, scale, hierarchy, layering, negative space and safe areas. Combine supplied original graphics, factual charts/maps and approved assets into an editable scene for Motion Composer; use a different arrangement when the concept demands it.
- **Boundary and pass:** Do not change the underlying claims, protected voiceover or caption clock. Re-layout portrait and landscape with readable focus and no overlap; edit one layer without resetting other layout, timing or motion values.

#### 5. DataMotion — factual charts and quantitative explanation
- **Owns:** Choose an appropriate chart, scale, unit, baseline, label density and reveal order from supplied structured values. Pass exact data provenance and editable parts into scene composition.
- **Boundary and pass:** Never invent, silently round away a meaningful difference or conflate units. Test exact plotted values, unsupported/missing input, truthful axis labels and legibility at final resolution.

#### 6. GeoMotion — geographic explanation
- **Owns:** Choose a projection, viewport and the important place labels from verified local geography. Produce editable pins, route or areas and handle dateline crossings; share generic table parsing, not geographic algorithms, with DataMotion.
- **Boundary and pass:** No guessed coordinates, authoritative-looking invented boundaries or unsupported map evidence. Verify known pins and crossings and flag ambiguous names instead of selecting a plausible-looking place.

#### 7. Motion Composer — shared editing clock and object keyframes
- **Owns:** Compose object poses using editable enter, hold, transform and exit cues; choose offsets, easing and holds that suit speech and display time. Preserve user keyframes and evaluate the same clock in preview and delivery.
- **Boundary and pass:** Do not warp the narration clock, add arbitrary transitions, or stack transforms twice. Test scrub, loop, retime and one-layer override at exact frames; unchanged objects, captions and audio must stay aligned.

#### 8. CameraMotion — framing and attention
- **Owns:** Choose a stable frame or purposeful move from story focus, canvas and safe-area constraints. Provide a single editable base pose for the approved Camera & Depth engine; preserve framing continuity at cuts.
- **Boundary and pass:** Do not crop required evidence, key text, or captions to make a move more dramatic. Compare portrait and landscape framing and demonstrate an intentional static choice when a move harms clarity.

#### 9. DepthMotion — camera-relative depth and parallax
- **Owns:** Derive bounded per-layer movement from the same camera pose and explicit depth, retaining linked inheritance and separate user controls inside Camera & Depth.
- **Boundary and pass:** Do not invent unsupported depth or double-apply the camera; a neutral layer must stay neutral. Compare near/far, inherited and neutral cases against saved legacy behavior and actual preview/export transforms.

#### 10. PhysicsMotion — constrained object physics
- **Owns:** Choose and bound spring, bounce or gravity only where the scene supports that behavior. Provide deterministic editable offsets on opted-in layers, taking beats, existing animation and collision limits into account.
- **Boundary and pass:** Do not perturb factual labels, caption anchors or locked layer positions. On repeated renders, verify the same seed and timing produce the same event and motion; reject or clamp unstable parameters.

#### 11. ParticleForge — motivated procedural detail
- **Owns:** Choose whether rain, dust, particles or similar texture actually communicates a phenomenon. Budget placement, lifetime, count, seed and opacity, and preserve editable settings.
- **Boundary and pass:** No decoration that obscures evidence, density that exceeds resource limits or random variation between identical renders. Verify deterministic frame output, bounded performance, and removal without altering other layers.

#### 12. Editorial Studio — evidence graphics and attribution
- **Owns:** Within the consolidated documentary domain, choose the clearest truthful quote card, label, callout, credit or comparison from supplied evidence. Preserve source links and exact quotations.
- **Boundary and pass:** No invented attribution or rewritten quote presented as original. Verify every visible attributed element points to its correct source and old Editorial identifiers still render and reopen correctly.

#### 13. Documentary Studio — evidence-led scene direction
- **Owns:** Use approved documentary inserts only if they improve explanation. Choose the relevant source range and surrounding editable graphics; label archive, illustration and reconstruction distinctly. Share the renderer with Editorial Studio while preserving the two workloads.
- **Boundary and pass:** Do not treat a reenactment as real footage or require footage to finish a graphics-only video. Verify source ranges and credits in preview/export, and check legacy documentary scene rendering before a merger ships.

#### 14. Caption Studio — accurate, accessible timed speech
- **Owns:** Preserve words and approved corrections, align to the original narration/sample clock, choose readable line breaks and positioning under the selected profile. Support explicit speaker/non-speech information when supplied; keep caption tracks, styles and sidecar output editable.
- **Boundary and pass:** Do not paraphrase a transcript silently, fake a speaker, or animate captions at the cost of readability and timing. Test long lines, Bengali/Hindi and English only for claimed support, mixed-script punctuation, motion safe areas and caption-on/off. Compare saved timing and an exported caption boundary to the same source cue.

#### 15. TypeMotion — expressive editorial typography
- **Owns:** Decide whether and when an editable title, word, or callout deserves movement to aid understanding. Choose type hierarchy and reveals that keep the reading order; consume Motion Composer timing and coordinate with Caption Studio safe areas.
- **Boundary and pass:** Never replace, retime or obscure the transcript. Edit a character/word layer, verify the result and local-font fallback in rendered frames, and prove a plain readable option wins when an elaborate treatment is worse.

#### 16. ChromaCraft — shot matching and color finishing
- **Owns:** Choose a consistent project look and restrained per-shot corrections with skin/legibility protection, and exercise editable lighting or image adjustment only where the renderer actually supports it. Keep accurate evidence appearance where it matters.
- **Boundary and pass:** No overwritten source, hidden exposure shift that erases meaningful details or unsupported color claim. Test bypass, contrast readability, locks, similar-shot matching, and preview/export parity with the chosen output profile.

#### 17. VoxScore — background music and speech-aware delivery
- **Owns:** Choose an appropriate approved local music bed or silence, cue it to story structure, and shape fades and speech ducking. Return independent music timings and gain decisions for AudioMaster.
- **Boundary and pass:** Do not schedule Foley, remove speech or fetch music online. Verify a speech passage, pause and no-music decision; preserve user mute and check the actual output gain recovers correctly after speech.

#### 18. KinetiFoley — meaningful event sounds
- **Owns:** Choose whether a scene action actually needs a cue; align each cue to the action, de-duplicate and respect protected speech windows. Return independently editable cue IDs, timing and level.
- **Boundary and pass:** Never supply a music bed or fire stale or repeated cues after seeking. Test an appropriate single event, a quiet scene and overlapping reservations, and prove muting a cue changes only that cue in rendered audio.

#### 19. AudioMaster — coherent, measurable final mix
- **Owns:** Use a shared clock to mix independent narration, VoxScore music and KinetiFoley stems; choose balancing, fades, headroom and profile-appropriate levels. Respect manual settings and account for pre-applied music attenuation to avoid double ducking.
- **Boundary and pass:** Do not invent narration, reassign effects, or flatten stems such that individual edits disappear. On decoded output verify intelligibility, channel and sync, no clipping at the qualified target, and that mute or gain changes on one stem preserve all other timings.

**Practical reporting:** For each contract keep the observed version, direct user-facing test run, supported data/language/format ranges, reasonable CPU/memory/disk limits and failure fallback. A draft can flag an uncertain beat, but a promised studio-ready output cannot hide a required repair. Apply the near-zero-manual-edit release gate in §6.2 across the coherent human-facing workflow.

## 5. Build in this order: KCF-000 to KCF-010

These 11 IDs are milestone gates in one master directive, not 11 separate prompts. Close each gate with evidence before starting its dependent work. Independent infrastructure or review tasks may run in parallel, but never ship partially integrated work as finished.

| ID | Build | Acceptance before advancing |
| --- | --- | --- |
| **KCF-000 Baseline and contracts** | Reproduce exact candidate, record Node/Bun/browser/encoder versions, capture available scripts and current failures, lock project/asset/beat schemas, define deterministic demo fixtures, add build instructions. | From a clean checkout, frozen install, lint, test, build and documented local launch pass or have precise blockers. Record the immutable SHA and logs; no live release. |
| **KCF-001 Project integrity** | Qualify and complete existing IndexedDB save/reopen, recovery, snapshots, revision guards, missing-media checks and portable backups; add only missing migration/relink coverage. Add content-addressed references and log least sensitive metadata. | Interrupted write recovers a previous valid project; two projects cannot overwrite each other; relink preserves source ranges; old fixture migrates without data loss; undo stays atomic. |
| **KCF-002 Input and local transcript** | Import narration, script, SRT, images and clips. Add local English, Hindi and Bengali adapters only after independent license/quality verification. Preserve original audio, add editable timestamped transcript and manual correction. | Test all supported input paths and each claimed language on its own held-out native-speech fixture. Measure timestamps and WER/CER separately. No English sample qualifies Hindi. Local-only mode succeeds with network blocked. |
| **KCF-003 Visual grammar and composition** | Extend existing illustration-first PulseCut and native layers with a graphics compiler: concept-specific scene families, independent object tracks and materially different styles. | From one script, generate two distinct coherent treatments and three scene-specific layouts. Inspect timelines and actual frames to prove object entrances, transformations and exits. |
| **KCF-004 Semantic direction and motion** | Extend the local beat planner to direct what changes on screen, causal ordering, holds, focal hierarchy and transitions. Preserve narration anchors. | Story fixtures cover contrast, process and causality. A reviewer can identify the visual action from the rendered scenes; changing one beat leaves protected beats intact. |
| **KCF-005 Editable production assembly** | Compile the directed sequence into native graphics, editable effects, sound and caption tracks; support lock, replace and atomic undo. Integrate equivalent rendering contracts before claiming a backend is interchangeable. | Same seed and revision reproduce composition and timing. Acceptance test: from a completed automated render, replace one object or image only, preserve every other layer’s data, timing and IDs, rerender, and confirm the creator can personally click Download for both the revised video and the editable project. |
| **KCF-006 Sound, captions and finishing** | Automatically assemble and finish narration, Foley/music, mixing, captions, framing, contrast and transitions. Preserve all controls. | Confirm rendered speech is audible, anchors within one frame, captions legible and in safe areas, and sound does not mask narration. |
| **KCF-007 Optional documentary evidence and QC** | Extend AssetVault for segment-level footage evidence, exact ranges, rights review and documentary inserts. Complete producer review for both graphics-first and mixed modes. | Graphics-only completion needs no footage. Optional retrieval passes held-out evidence and false-match gates; unknown rights and unresolved output errors remain visible. |
| **KCF-008 Reliable local delivery** | Shared deterministic preview/export evaluator (one scene graph, timestamps, assets, fonts, motion curves, seed, and mix), render queue, cancellation/resume policy, CPU baseline, optional documented GPU fast path, captions and source manifest. Verify only supported codec/container sets. | Reopen actual output and compare first/last frame, frame count, color, text, audio, timing and captions. Check cancel, low disk, app restart, missing assets, invalid codecs and corrupt partial files. Do not advertise a codec merely because a dropdown exists. |
| **KCF-009 Performance, security and offline pack** | Limit jobs by real CPU/RAM/disk; proxy large media; segment long work; verify model/runtime/browser/encoder artifacts; close public routes and protect localhost. Create a reproducible optional offline install pack. | Complete representative offline jobs without external API traffic, no unlimited worker expansion, no leaks across repeated jobs, no secrets in logs, and readable error/recovery guidance. Report licensed components and exact hashes. |
| **KCF-010 Release qualification** | Run candidate `verify:release` plus independent user workflow and current acceptance set. Pack a private candidate with changelog, known limits and source recovery steps. | A clean machine can install, open, create, save, resume, edit and deliver the benchmark projects. Freeze the exact qualified build. No “production ready” claim until the release gates below pass and the owner approves release. |

### Standard task instruction for future coding

For every KCF task, read this directive, the last verification record and the actual files first. State the exact base commit and intended file changes. Reproduce the bug or missing workflow. Build in a private feature branch; keep existing behavior, local editing and manual fallback intact. Run the smallest meaningful tests first, then the required integration gates for that task. Write the result to a verification record with commands, metrics, commit, unsupported cases and remaining blockers. Stop at the requested ID; do not merge or deploy. Never mark a command, AI output, codec, mobile build or model as verified merely because a stub or script exists.

---

## 6. Release gates and initial engineering targets

These are **targets**, not measurements of the current build. Both deliverables are required: a render that passes QC and its fully editable project. A valid container alone is not a visual-quality pass. In KCF-000 fix the small benchmark corpus and hardware description, then preserve them for comparisons.

| Gate | First measurable target |
| --- | --- |
| Original graphics quality | Review decoded frames and continuous playback for concept-specific visual actions, typography legibility, object continuity and different compositions across scenes and style runs. Reject repetitive stock layouts, broken motion, clipping, and unlabeled placeholder-only scenes. |
| Deterministic preview/export parity | Compare decoded first, last, middle, motion-extreme and transition-boundary frames against the preview evaluator on the same frame grid. Document codec/color tolerances; verify actual audio presence, channel levels, timing, caption boundaries and output metadata. Repeat the same render and ensure changes to one object affect only intended frames. |
| Optional footage evidence retrieval | On at least 100 manually annotated held-out documentary/explainer beats, top-3 recall ≥85% against approved source segments and false auto-fill ≤5% among automatically accepted placements. Report *coverage* too so a planner can't pass by refusing everything. Separate person/action/context cases and compare the same corpus with the filename-only baseline. |
| Honest gaps | Every deliberate no-match fixture produces a flagged editable gap using the fixture's prescribed confidence policy. Reviewers can override without losing the original evidence trail. |
| Timing and editability | Drift between rated narration anchors and rendered captions ≤1 output frame. Source bytes unchanged. Timings, layers, provenance and lock state survive save/reopen and Undo/Redo. |
| Offline privacy | With egress disabled, import, editing, supported local inference and local export do not read from unexpected external services, upload fixtures, or require a paid key. Online APIs are disabled unless explicitly enabled for that job. |
| 8 GB baseline | Measure peak combined resident memory, scratch disk, cold/warm time and p95 for the locked short and long suites on CPU-only 8 GB hardware or a disclosed controlled limit. Start with one heavy inference/render job and a combined budget below 4 GiB for KinoCraft's local processes. If missed, fail or fall back clearly; do not stall the machine. These targets are not proof of smooth 4K editing. |
| Failure recovery | Pass kill app midway, recover checkpoint, cancel export, relink source, reject wrong output codec, low disk, failed external request (if opt-in), malformed media, stale generation and unavailable model. Never turn a failed job into a claimed success. |
| Story/format checks | Real local 3–5-minute graphics-first explainer without footage and a mixed-evidence counterpart, plus longer stress run; portrait and landscape, accents/pauses, incorrect filenames, missing shots, reused assets, charts, negative timing edge cases and stereo/mono sources. Cover English, Hindi and Bengali per claimed support, using licensed or user-approved material. |
| Deliverable correctness | Verify actual video/audio/caption readback with tracked build and approved encoder. User must be able to open an editable project export and understand exactly what remains unverified. |

**Performance reporting:** Report model/provider, runtime version, CPU/GPU, RAM, max RSS, output resolution/codec/duration and representative sample counts. Separate CPU results from GPU or browser performance. Report latency and accuracy distributions rather than a fastest cherry-picked clip.

### 6.1 Studio workflow and delivery acceptance

These additions complete the path from an autonomous first cut to a professional handoff. They extend the existing milestone gates, not a separate set of engines or permission to declare currently unsupported features ready.

| Studio requirement | What KinoCraft must make possible | Evidence before claiming support |
| --- | --- | --- |
| Review and revision control (KCF-005, KCF-010) | Save named cuts, compare A/B with the same playhead and listening level, and attach frame-accurate notes to a specific revision. Mark shots as pending, approved or locked. PulseCut may propose a replacement with a reason and a before/after preview; it cannot silently rewrite approved ranges. Review is optional for the first automated cut. | Reopen both revisions, resolve a note with one targeted edit, and confirm unchanged shots and audio stay bitwise or semantically unchanged according to the stated tolerance. Autosave restores both notes and locks after an interrupted edit. |
| Editorial finish and visual identity (KCF-003, KCF-004, KCF-006) | Use a reusable local style kit for fonts, palette, graphic rules and safe areas without imposing identical layouts. Offer practical timing, cut, hold and sound choices based on meaning and pacing, not presets alone. Verify readability, contrast, focal hierarchy and visual continuity across adjacent shots. | Give the same narration two meaningfully different treatments, inspect real frames and full playback, catch an intentionally clipped or repetitive shot, and revise it without losing protected edits. |
| Sound finishing and accessibility (KCF-006, KCF-008) | Keep editable dialogue, music and Foley stems with independent gain/mute and no duplicate ducking. Measure the selected delivery profile's loudness, true peak, silence and intelligibility; report failures rather than boosting blindly. Provide editable captions with speaker and non-speech cues where supplied, and keep essential text readable without color or sound alone. | Inspect and listen to a decoded master plus separate stems when offered; compare caption timing, text clipping and readability in portrait and landscape. An intentionally masking effect, clipped mix or overlapping caption must produce a specific actionable finding. |
| Output profiles and colour fidelity (KCF-008) | Let a creator select a supported delivery profile with explicit aspect, frame rate, resolution, codec, color metadata and audio layout. Produce a checked master and optional review copy, captions, and stems only where verified. Do not claim HDR, exact color or supported encodes from an unchecked option. | Probe each output, decode representative frames and audio, check safe areas and actual metadata against its profile, and compare preview under the same color assumptions. Reject an unsupported combination before starting a long render. |
| Evidence and credits (KCF-007, KCF-010) | Link factual graphics and documentary inserts to supplied source IDs, source time ranges and rights/attribution records. Distinguish illustration, reconstruction and actual footage. Give the creator a local credits report; a missing right or source does not become an invented attribution. | Open a sample project and trace a visible claim, a footage insert and a music cue to their recorded sources. Missing, ambiguous or unapproved evidence is flagged with the exact affected shot. |
| Portable handoff and preflight (KCF-001, KCF-008, KCF-010) | Before render, show unresolved media, unavailable fonts, unqualified output options, required storage and whether anything is intentionally skipped. Package editable projects with safe relative relinks, a dependency and rights manifest, and portable captions or audio stems when selected. Keep drafts and publishable outputs clearly distinct. | On a clean local profile, open a handoff with networking disabled, relink moved assets, preserve semantic IDs/timestamps, recreate the same shot, and demonstrate actionable recovery for intentionally missing media, fonts or disk space. |
| Studio usability under load (KCF-009, KCF-010) | The editor stays responsive while previews or renders run. Provide keyboard-first access, clear current job state, cancellable jobs, a visible dirty/save state and a safe way back from a rejected change. Do not mask a stalled task with fake progress. | From a fresh session, complete import → automatic cut → targeted edit → compare → export using documented keyboard and pointer paths; cancel while continuing to edit and confirm the last good project remains intact. |

**Create what the story needs; relink only what must stay original.** An absent pre-existing graphic is not missing media. If a beat needs an illustration, diagram, title, animation, chart or background, PulseCut must ask the appropriate engine to create the editable element by default; AssetVault is an optional reuse or evidence source, not a prerequisite for a graphics-first cut. For an existing generated layer, retain a versioned recipe, seed, palette, timing and manual overrides so a missing cache or exported intermediate can be regenerated locally without discarding edits. If exact regeneration is impossible, flag the specific difference and offer a replacement without overwriting a locked or edited layer.

A missing creator-supplied recording, interview, original footage, or attributed evidence is a different case. Identify the exact original and offer relink or recovery. If an illustration is appropriate, label it as a new illustration or reconstruction, not the original source or evidence. Do not fabricate absent numbers, factual inputs or likeness/voice substitutes. Continue independent or graphics-only work rather than stalling the entire project over optional external footage.

**Distinction test:** Starting with only narration and no image files, create appropriate original graphics automatically. Remove only a generated preview cache and confirm local regeneration preserves scene timing and edits. Remove a referenced original interview, reopen and confirm KinoCraft identifies it and offers relink, while the independent graphics still work and no synthetic clip is presented as that interview.

**Studio-ready rule:** A verified video file is necessary but not sufficient. The creator must be able to review the cut, make a precise and reversible edit, trust its sound and evidence, reopen the editable handoff cleanly, and reproduce the chosen delivery profile. Run a first-cut challenge and a revision/handoff challenge before calling the workflow studio-level. An unsupported optional deliverable may be left out only if the chosen profile does not require it and the limitation is visible.

### 6.2 The decisive acceptance test: an unattended, editable first cut

**Studio Auto is the default production path.** Start from one local narration, script or SRT; a creator may select a short project-level brief (language, audience, treatment, aspect ratio, pace or limits on music/evidence), but the default path must not require hand-written shot prompts or picking one engine per beat. Existing manual tools and controls remain available. An editor can choose an optional review checkpoint without turning an unattended acceptance run into a manually assembled one.

**Primary product requirement: near-zero required editing by the creator.** After the creator supplies the source and any optional overall brief, Studio Auto must deliver a complete, coherent, studio-quality edit without asking for per-shot instructions. PulseCut must automatically decide, apply and check each necessary visual beat and cut, transitions (including choosing no transition), layout and movement, scene lighting where supported, shot matching and color grade, voice-over placement and intelligibility, background music and ducking, event-timed sound effects, captions, and final finishing and local render. Use original graphics and the approved local workflow. No missing optional effect justifies stopping an otherwise good cut; no mandatory defect may be hidden. A check or click to download is not manual editing. An optional creator touch is for taste, not to fix timing, blank shots, unreadable text, inconsistent lighting/color, masked narration or missing audio.

**Measure the owner's “almost zero, perhaps 1% touch” target instead of promising a percentage.** On held-out projects, count required repair interventions and active editor time after input separately from optional taste edits, review and the final click. Record which stage forced any repair. A publish-ready Studio Auto acceptance run requires zero manual fixes after input; a run that needs repair is evidence of a remaining gap, even if its output plays. Keep all resulting decisions editable. Do not use false confidence or relabel an incomplete output to hit the goal.

**Run three challenges, with no hidden manual staging.**

1. **Autonomous first cut.** From a clean project and a held-out input, use the exact user-facing PulseCut entry and leave it to choose engines, create original visuals where no image exists, align motion, assemble sound/captions, resolve conflicts and render locally. Inspect a causal process unrelated to the original valve example, a fact-based comparison with supplied data, and a documentary passage where a real insert is optional rather than mandatory. Include a mostly silent pause, a beat that does not warrant new visuals, and an ambiguous passage. Keep a separate, declared known-good demonstration; it does not count as a held-out test.
2. **Quality of choice.** Compare blinded outputs from the existing baseline and candidate for the same input and treatment. Rate meaning-to-visual fit, edit rhythm, subject continuity, intelligible narration, readable type and lack of repetition; record a concrete reason at each failed beat. Also check that changing the narrative changes the design, while changing treatment preserves factual meaning and timing. Report the share of beats solved without intervention, the accurate review rate on ambiguous cases, and the low-confidence or missing stages separately; refusing everything or adding decoration to every beat is not a pass. No published “studio-grade” claim based on a single good still or a model's verbal self-rating.
3. **Precise edit and handoff.** After the automatic first cut, replace one drawing or timed sound cue using normal tools, render again, then reopen the portable project on a clean profile. Verify that only the intended layer, cue or protected range changes, that original source bytes remain intact, and that the changed frames or samples are visible in the decoded delivery. Deliver a playable local master and the fully editable project, with no developer in the loop.

**Acceptance report and safe fallback.** Capture build and test hashes, stage outcomes, choice and reason per affected beat, detected gaps and which costs, quality or time limits were hit. Store only what is needed locally rather than copying raw narration into telemetry. Keep a lower-confidence scene editable, indicate exactly what needs review, and continue independent stages without publishing or fabricating. A failed or knowingly incomplete job is a review draft, not a release success. Stop at the verified milestone and leave publishing to the creator.

---

## 7. Ownership, security and release discipline

**Owner's offline creation rule (18 December 2026).** In the KinoCraft production path, PulseCut and its engines must generate new graphics, titles, charts, maps, animation and scene elements locally from the project brief and supplied data. Use creator-provided sources, locally generated elements, or existing licensed local project assets. Do not browse, download or substitute Internet-sourced images, footage, fonts, graph templates, sounds or graphics during production. The older optional web AssetVault discovery is not permitted in this production path; test that it cannot run even if older saved preferences enabled it. The renderer must not require CDN scripts, remote fonts, online AI, or a live package fetch to complete a supported local job.

**Development tools are different from imported content.** Reuse the existing GSAP and Remotion components where their actual capabilities and license permit; their presence in source does not prove preview/export parity. Consider a locally bundled, properly licensed dependency only for a demonstrated missing capability: for example D3 for authored data-driven visualizations, Three.js for a genuinely necessary original 3D explanation, or HyperFrames as a separately benchmarked renderer candidate if the current path demonstrably falls short. Do not add a duplicate runtime, replace a working renderer, or adopt a package merely because its GitHub repository is public. Pin versions, review licenses and distribution conditions, keep authoring/edit controls, and validate quality, offline behavior, resource cost and real output before admission. Tool acquisition and validation happen at development/package preparation time, never as a hidden step in a user's render.

- Never send narration, media thumbnails, prompts derived from private media, or project metadata to any provider by default. If a future opt-in exists, show what leaves the machine, why and which service receives it; honor a later cancellation. No saved broad approvals.
- Keep localhost APIs loopback-only with trusted request boundaries, throttling and limits. For any public mode require authentication, authorization, quotas and redacted logs before exposure. Never log raw media/transcript by default, trust renderer path input or embed secrets in client code.
- Only load separately approved, checksum-pinned models and local tooling. Retain license notices and document what can be redistributed independently. For codecs, report actual tested availability, not blanket licensing promises. Never claim standalone Remotion output shares the native timeline unless deterministic parity has passed.
- Maintain project backup/migration policy. Test an actual restore before release. Write exports to a temporary path and publish a finished filename only after readback verifies it. A PNG fallback must be labeled as an image, never as a successful MP4.
- Preserve existing tools and keyboard access. New work cannot hide working actions without an approved usability decision. Keep panels responsive but do not open an unrelated redesign while stabilizing this pipeline.
- **No release on partial success.** The release report must label every capability as implemented, verified, partial, unverified, or blocked. Close open risks explicitly. No GitHub Actions, Vercel deploy or new paid resources without owner approval.

---

## 8. First coding assignment for later use

> **KCF-000 only.** Verify exact candidate `98ec7c3c289af3727f65bfd984ccd7c57d05d5c0` before changes. Record the working frozen install, lint, focused tests, build and local launch commands, and reproduce one offline script/narration→original editable graphics→finished sound/captions→locally rendered master path with a deliberately missing asset. Report persisted project state, exported media readback, network behavior and time/memory evidence. Define the versioned asset, beat, candidate, decision and job contract without replacing existing working implementations. Use a private branch or return a patch. Do not start KCF-001, merge main or deploy. If a build or workflow fails, document the failure with exact reproduction and a scoped recovery step; never substitute a mock result.

## 9. Source audit appendix

### What was actually checked

This document followed a **read-only GitHub inspection** of both exact revisions. No new build, browser endurance run, deploy, or media API call was performed as part of this document. No workflow runs were returned for the exact candidate SHA at audit time. The repo contains a substantial suite (139 test files in the candidate tree); that count is inventory, not the number of passing tests. No completion percentage is assigned.

The candidate's own [P17.1 release audit](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/P17.1-RELEASE-AUDIT.md) calls it beta and names outstanding browser, Windows, dependency, authenticated export/recovery, mobile and 5/15/30-minute endurance evidence. Its [release verification script](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/scripts/verify-release.mjs) checks local tooling, automated verification, benchmarking and dependency audit, but deliberately does not certify production. Use actual logs and the manual gates above, not the branch name, as the release decision.

- **Existing graphics paths differ.** [PulseCut Visual Studio 3.0](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/PULSECUT-VISUAL-STUDIO-3.md) documents editable native VectorForge layers and deterministic topic-family motion; [Illustration-first repair](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/PULSECUT-ILLUSTRATION-FIRST.md) adds non-text visual validation and flagged abstract review compositions. [Composition engine](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/COMPOSITION-ENGINE.md) describes standalone Remotion/GSAP JSON-to-MP4, not integration into native PulseCut editing or export. Treat unification and visual breadth as future work.
- **Local planning exists.** [PulseCut's candidate path](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/src/components/PulseCutModal.tsx#L626-L665) compiles editable scenes using curated assets and uploaded AssetVault entries. This does not establish segment-level visual/action understanding or an independently measured selection accuracy. Build that on top of the current planner, not in a parallel rewrite.
- **Strict offline is a mode, not every option.** [Candidate server](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/server.ts) defaults to loopback/local request policy, with local transcription or existing SRT/pasted text. Optional open-asset discovery can send short caption-derived search terms to Wikimedia Commons; leave it off in strict-offline mode. A listed license or attribution field does not settle distribution rights.
- **Storage recovery already exists.** [Project store](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/src/utils/projectStore.ts) has IndexedDB, snapshots, revision and missing-media checks. [Portable backup](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/src/utils/projectBackup.ts) can include project media/fonts within a 256 MiB cap. Do not claim cross-origin/cloud sync or that every AssetVault item is backed up automatically.
- **Hosted preview is not the local engine.** [Vercel status route](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/api/cloud-status.js) explicitly indicates a browser-only deployment without the full renderer, transcription or production tools. [Private hosted rendering](https://github.com/nurulhsk/Kinocraft/blob/98ec7c3c289af3727f65bfd984ccd7c57d05d5c0/CLOUD-RENDERING.md) is a separate single-user candidate, not production multi-tenant infrastructure. Keep it out of the required local workflow.
- **Immediate next action when coding is approved:** run KCF-000 on the **candidate**, measure one complete graphics-first local pipeline with actual decoded render and reopened editable project, and write down the exact failures before increasing feature count. This document itself does not authorize changes to main, a live site, or billing settings.

## Project acceptance update: native 60 fps delivery

The commissioned reference project accepts native 16:9 Full HD (1920×1080); 60 fps or higher is mandatory. UHD (3840×2160) at 60 fps is optional and must not delay the verified Full HD route. Select this profile per project/export; preserve existing defaults and lower-resolution draft options. Count native frame evaluation at each output timestamp, never an upscale or duplication of a lower-resolution/fps draft. Keep source audio alignment and editability intact, use bounded local rendering with cancellation, and verify output frame size, rate, relevant changing motion frames, full-duration decode and audio sync. A 720p/24 end-to-end smoke is baseline functionality, not final delivery. A supported render profile does not establish studio-grade scene quality. See [KCF-000 evidence](KCF-000-BASELINE-EVIDENCE.md).
