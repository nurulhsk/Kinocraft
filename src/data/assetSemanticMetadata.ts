import { conceptIllustrationPhrases } from './conceptIllustrations';
import type { LibraryAsset } from '../types/studio';

// Exact icon identifiers only: no inferred meanings from arbitrary category labels.
const concepts: Readonly<Record<string, readonly string[]>> = {
  'solar-panel': ['solar power','renewable energy','photovoltaic'],
  'wind': ['air movement','wind speed'],
  'battery-charging': ['energy storage','charging electricity'],
  'microscope': ['laboratory research','magnification','scientific observation'],
  'stethoscope': ['medical examination','clinical diagnosis'],
  'coins': ['currency','money','payment'],
  'wallet': ['personal finance','money storage'],
  'tree-pine': ['conifer','evergreen tree'],
  'droplets': ['water droplets','liquid moisture'],
  'factory': ['industrial manufacturing','production facility'],
  'graduation-cap': ['academic graduation','education qualification'],
  'globe': ['planet earth','world geography'],
  'map-pin': ['geographic location','place marker'],
  'hourglass': ['elapsed time','countdown'],
  'shield': ['protection','defense'],
  'sprout': ['seedling','plant growth'],
  'truck': ['road freight','goods transport'],
  'book-open': ['reading','open book'],
  'heart-pulse': ['heartbeat','cardiac monitoring'],
  'circuit-board': ['electronic circuitry','printed circuit board'],
};
export function curatedAssetPhrases(asset: LibraryAsset): readonly string[] {
  if (!asset.isCustom && asset.elementTemplate.type === "image") return conceptIllustrationPhrases(asset.id);
  if (asset.isCustom || asset.elementTemplate.type !== 'vector-icon') return [];
  const key = asset.elementTemplate.lucideIconName?.replace(/([a-z0-9])([A-Z])/g,'$1-$2').toLowerCase();
  return key && Object.prototype.hasOwnProperty.call(concepts,key) ? concepts[key] : [];
}
export function enrichAssetSemanticMetadata(asset: LibraryAsset): LibraryAsset {
  if (asset.isCustom || asset.elementTemplate.type !== 'vector-icon') return asset;
  const key = asset.elementTemplate.lucideIconName?.replace(/([a-z0-9])([A-Z])/g,'$1-$2').toLowerCase();
  const extra = key && Object.prototype.hasOwnProperty.call(concepts,key) ? concepts[key] : undefined;
  if (!extra) return asset;
  const tags = [...new Set([...asset.tags,...extra])];
  return tags.length === asset.tags.length ? asset : {...asset,tags};
}
