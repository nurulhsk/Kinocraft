/**
 * Combined production plan (owner 2026-12-23, next step):
 * all 14 repo tools, gathered into one
 * downloadable plan file instead of 14 separate downloads.
 * Pure text building — reads tool outputs, mutates nothing,
 * and never touches PulseCut scene building.
 */
export interface CombinedPlanEntry {
  repo: string;
  capability: string;
  plan: string;
}

export function combinedProductionPlan(
  entries: CombinedPlanEntry[],
  sceneCount: number,
): string {
  const header = [
    '# Kinocraft combined production plan',
    '',
    `Scenes read: ${sceneCount}`,
    `Repo tools included: ${entries.length} of 14`,
    'PulseCut scene building was not changed by this plan.',
    '',
  ];
  if (!entries.length) {
    return [...header, 'No repo tools in this plan yet.', ''].join('\n');
  }
  const sections = entries.flatMap((entry, i) => [
    `## ${i + 1}. ${entry.repo}`,
    '',
    entry.capability,
    '',
    '```text',
    entry.plan.trim(),
    '```',
    '',
  ]);
  return [...header, ...sections].join('\n');
}
