# KinoCraft Scene Blueprint Contract
## Graphics-first direction, editable finishing, and deterministic render

This is the engineering companion to [the master directive](KINOCRAFT_MASTER_BUILD_DIRECTIVE.md), not an implemented-feature claim. Read it before KCF-003 through KCF-008.

## 1. The product boundary

Given a script or voiceover, the default job finishes the **whole video**: visual direction, scene-specific layouts, motion, editorial cuts, transitions, color, captions, audio, local render, and output verification. The producer is not required to approve each scene. They can change one detail in the fully editable project and download the completed video and project themselves. KinoCraft must not publish online automatically. Footage may support a documentary beat, but footage retrieval is not the explainer engine.

Think of the workflow as a creative director that specifies the scene, then the same shared timeline evaluates its layers for preview and final rendering. Use the candidate's editable PulseCut / VectorForge work and existing production tools. The documented isolated Remotion/GSAP renderer is not yet evidence of a unified native timeline. The preferred integration is shared data and comparable evaluated frames, not a new parallel project format or arbitrary AI-generated JavaScript.

## 2. One validated intermediate representation

Version the scene blueprint. Treat JSON as untrusted data: validate it, refuse unknown operators, prohibit arbitrary code, URL fetches and raw filesystem paths, and cap depth, layer counts, image dimensions, vector complexity and animation curves. Settings are suggestions until an authorized automatic or manual job applies them in one reversible project revision.

| Record | Required content |
| --- | --- |
| ProductionIntent | project revision, local asset registry, script/narration source, locale, aspect, FPS, output presets, model and style IDs, generation seed |
| NarrationBeat | stable beat ID, exact audio sample anchors, semantic intent, voice emphasis windows, protected holds, confidence and provenance |
| VisualArgument | what viewers must understand, visual relationship (sequence, comparison, cause, scale, geography or transformation), required evidence and data constraints |
| Scene | stable ID, frame range, visual argument, layout strategy, style tokens, camera, transitions, focus order, layer count/order and QC warnings |
| Layer | stable ID, semantic role, typed content or local asset reference, blend, mask, visual order, anchor, enter/hold/transform/exit motion and editable named properties |
| Grade | per-sequence working space and editable per-shot grade, intent and safe ranges; no destructive transformation of original sources |
| AudioPlan | narration sample ranges, editable music/Foley, fades, duck automation, loudness target and caption alignment |
| DeliveryManifest | approved model/build versions and source digests, exact render inputs, supported output metadata, verification evidence, project and video download handles |

Frames and audio positions are integer/rational; derive seconds only for display. Generating a scene should express **why a visual action explains the beat**, not just put the words on screen. Asset references use project IDs, never model-authored URLs or executable snippets. Neither a silent placeholder nor an incorrect completed row can count as a render.

## 3. Direct the edit, not one template

Choose layouts using the information being explained. A process can grow step by step; comparisons can share a stable axis; a geographic beat may need a map; a mechanism can use an animated cutaway or exploded view; a change over time can use a chart, if the source actually supplies data. Each important object can enter, persist, move, transform, interact and exit independently. Decide when motion should *stop* so the viewer can read. Do not animate every caption or repeat the same card composition in different colors.

Style changes must be structural as well as cosmetic. Start with contrasting grammars such as editorial collage, scientific blueprint, kinetic typography, clean data graphics, tactile illustration and restrained dimensional diagrams. Each grammar provides distinct layout and motion choices, readable multilingual typography, fallback fonts, caption safe areas, color/contrast and accessibility budgets. Let style remain coherent across one video without forcing its scenes to share an identical layout.

### Concrete example: explaining how magnets line up a compass

- **Beat 1, show orientation:** field arrows enter on a stable grid. A compass ring, needle, north label and guide arrows are distinct editable layers. The needle is initially still so viewers understand the reference.
- **Beat 2, show the cause:** the field line direction changes. The original ring holds and the needle rotates toward it, with separate emphasis highlights and labels. Do not animate all objects together or make illustrative field lines look like physical moving strings.
- **Beat 3, show comparison:** the layout reorganizes into a split view: same compass, two field directions. Both needles and labels are independent. A sound cue is timed to the comparison, not to every object entering.

A blueprint treatment might use fine vectors and directional traces; an editorial cut-paper treatment would use moving illustrated pieces and different camera framing. These are materially different scene designs. Optional real compass footage is clearly labeled as illustration and never replaces the essential causal animation.

## 4. Keep optional intervention genuinely granular

The user must be able to swap one object/image, edit one label, retime an entrance, grade one shot, or change one transition without resetting unrelated layers, scene timing, music or narration. A targeted scene regeneration must honor stable IDs, locked decisions and an explicit rerun range. Reuse existing project transactions rather than writing an alternate undo history. Revision races cause a review conflict instead of an overwrite.

The default automatic run should continue without manual tuning where it can. Missing optional footage must not stop a sound original graphic. Missing critical facts, incompatible media, unconfigured narration for script-only jobs, or invalid render conditions must produce a specific recoverable status; never claim a publish-ready file. Freeze a deterministic render revision before export, and allow the creator to choose when to download either artifact. Completing a render never triggers upload or publishing.

## 5. Development and acceptance fixtures

1. **Multi-style direction:** one narrated explainer, two materially different style treatments, and at least three meaning-specific scene layouts in each. Independent enter/transform/exit motion must be visible at inspected frames.
2. **Complete default job:** local narration or valid script+approved narration → fully edited project → actual playable master, with captions, timing, audio and finishing. It must use no required user decisions or cloud provider during a qualified run.
3. **Single-object change:** reopen the fully edited project, replace one object and retime only its entrance. Assert every unaffected layer ID, time, grade, source and automation is unchanged. Rerender and verify both downloads independently. Verify Undo and redo.
4. **Evidence integrity:** deliberate false asset labels, missing optional footage, contradictory numbers and unsupported footage attribution must not become confident factual claims. If a chart source is absent, use a truthful labeled conceptual diagram or an explicit gap.
5. **Actual readback and parity:** decode first/end, enter/exit, transition and selected audio/caption frames from the rendered file. Check timing, codec, dimensions, expected color and audio; render the same saved revision twice within documented tolerances. Corrupt or partial output never gets a final download label.
6. **Resource/offline check:** shared frame/audio budgets, bounded jobs, cancel during rendering, resume proven checkpoints, deterministic seed, tested egress-off configuration. Separate CPU/Linux, Windows/desktop and optional GPU measurements. No production claim without real end-to-end evidence.

Build only the requested task in the master sequence. Record actual commands, fixture input and output hashes, limitations, and whether preview/editor alignment and output were independently verified. Neither this contract nor a passing component test is a claim that KinoCraft already generates an unattended finished video.
