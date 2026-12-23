/**
 * Combined production plan (owner 2026-12-23, next step):
 * the repo tools the owner turned ON, gathered into one
 * downloadable plan file instead of 16 separate downloads.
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
    `Repo tools included: ${entries.length} of 16`,
    'PulseCut scene building was not changed by this plan.',
    '',
  ];
  if (!entries.length) {
    return [...header, 'No repo tool is ON yet. Turn a tool on, then download again.', ''].join('\n');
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
