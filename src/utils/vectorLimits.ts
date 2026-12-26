/** Current editable drawing budget. Older limits of 40, 80, 128 and
 * 512 paths were raised to support detailed multi-object artwork.
 * All import, validator and editing operations enforce this capacity.
 */
export const MAX_VECTOR_PATHS = 960;
/** Maximum anchors in one editable simple path or contour. */
export const MAX_VECTOR_PATH_NODES = 320;
