/**
 * Editable drawing capacity. Phase 4 raised this from 40 to 80 paths; the planner union raised it
 * to 128 (main's budget) so Vector Forge grading/detail layers and
 * multi-object scenes are not forced thin by the editor cap.
 * Compatibility: every pre-existing drawing (<=40 paths) remains valid and
 * unchanged; the cap only permits larger new drawings. Scene compositions
 * are still multiple directed graphics, each within this budget.
 */
export const MAX_VECTOR_PATHS = 960;
