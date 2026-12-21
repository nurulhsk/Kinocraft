import {isVectorClipLinked,replaceUnlinkedVectorPath} from './vectorClip';
import {validateVectorGraphic,type VectorGraphic,type VectorPath} from './vectorForge';
import {simplifyVectorPath} from './vectorPathSimplify';

export const MAX_REPAIR_TOLERANCE=24;
export interface VectorStraightRepairPlan {
  before:VectorPath;
  after:VectorPath;
  selectedAnchor:number;
  removedCount:number;
  maxDeviation:number;
}

export function straightRepairRestriction(path:VectorPath):string {
  if(path.locked||path.hidden)return 'Unlock or show this path before simplifying it.';
  if(path.cornerRadius!==undefined||path.paintStack?.some(p=>p.kind==='pattern'))return 'Turn off live corners or pattern paint before simplifying this path.';
  if(path.contours?.length)return 'Compound paths stay unchanged. Choose a single contour.';
  if(path.nodes.some(p=>p.in||p.out))return 'Curved paths stay unchanged. Use Path Repair for exact Bézier subdivisions.';
  const stack=(path as VectorPath&{paintStack?:readonly {kind:string;strokeStyle?:{dash?:readonly number[]}}[]}).paintStack;
  if(path.strokeStyle?.dash?.length||stack?.some(layer=>layer.kind==='stroke'&&Boolean(layer.strokeStyle?.dash?.length)))return 'Remove dashes first; changing the geometry can shift dash positions.';
  return '';
}

export function planVectorStraightRepair(path:VectorPath,tolerance:number,selectedAnchor:number):VectorStraightRepairPlan{
  const restriction=straightRepairRestriction(path);
  if(restriction)throw new Error(restriction);
  if(!Number.isFinite(tolerance)||tolerance<0||tolerance>MAX_REPAIR_TOLERANCE)throw new RangeError('Use a tolerance from 0 to 24 artboard units.');
  if(!Number.isInteger(selectedAnchor)||selectedAnchor<0||selectedAnchor>=path.nodes.length)throw new RangeError('Select a valid anchor.');
  validateVectorGraphic({title:'Simplify straight path',paths:[path]});
  const result=simplifyVectorPath(path.nodes,{closed:path.closed,tolerance,preserveIndices:[selectedAnchor]});
  const after=result.removedCount?{...path,nodes:result.nodes}:path;
  return {before:path,after,selectedAnchor:result.keptIndices.indexOf(selectedAnchor),
    removedCount:result.removedCount,maxDeviation:result.maxDeviation};
}

export function straightRepairGraphicRestriction(graphic:VectorGraphic,index:number):string{
  if(!Number.isInteger(index)||index<0||index>=graphic.paths.length)return 'Select an editable path.';
  if(isVectorClipLinked(graphic,index))return 'This path is linked to a clip. Separate or remove the clip before simplifying it.';
  return straightRepairRestriction(graphic.paths[index]);
}

/** Build one immutable, clip-safe snapshot for workspace Undo/Redo. */
export function planVectorStraightRepairInGraphic(graphic:VectorGraphic,index:number,tolerance:number,anchor:number):VectorStraightRepairPlan&{graphic:VectorGraphic}{
  const restriction=straightRepairGraphicRestriction(graphic,index);
  if(restriction)throw new Error(restriction);
  const plan=planVectorStraightRepair(graphic.paths[index],tolerance,anchor);
  return {...plan,graphic:plan.removedCount?replaceUnlinkedVectorPath(graphic,index,[plan.after]):graphic};
}
