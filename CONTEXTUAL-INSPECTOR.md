# Contextual Inspector upgrade
Based on Classic Workspace (Documentary Studio). Only InspectorPanel.tsx and CameraMotionPanel.tsx were modified; AdvancedInspector.tsx is new. No workspace, timeline, engine, dependency or project schema changes.

- Original Inspector controls are unchanged, in original relative order. New sections are appended to their existing tabs.
- Properties shows graphic settings only for animated graphics; specialized panels are matched to graphic family. Layer timing appears only when a clip window already exists (activate it using the optional layer timeline). Restoring full scene duration hides this section.
- Motion tab offers compact add-keyframes and add-physics disclosures; existing configurations are labeled accordingly. Physics parameters are already conditional on the selected mechanism. Camera controls appear only when a scene is selected; detailed camera parameters are hidden until enabled, with presets available when expanded.
- Advanced sections start collapsed, at most one is open per displayed group, and selection changes reset expansion. Opening/closing sections does not modify project data. Existing panel drafts remain mounted while switching sections within the same selection.

## Verification
93 selected engine regression tests passed using TypeScript-transpiled current source. Custom asset storage and smart director tests, plus data catalog tests, were excluded. All 90 source modules were syntax checked before the final conditional timing addition; InspectorPanel was syntax checked again afterward. Archive comparison confirmed that only the two existing component files changed and that the original Inspector source is byte-identical after removing the moved/new controls. No full React build, live browser interaction, or video export test was performed. The optional layer timeline is unchanged; any pre-existing runtime issues in that feature are not fixed by this release.

## Run
Extract to a new folder, npm install, npm run dev. Keep the prior working installation as a backup.
