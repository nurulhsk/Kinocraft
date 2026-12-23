import {VectorLiveCompoundPanel} from './VectorLiveCompoundPanel';
import {preserveLiveCompounds} from '../utils/vectorLiveCompound';
import {MAX_VECTOR_PATHS} from '../utils/vectorLimits';
import {generateOfflineVectorFromPrompt,parseVectorCompositionPlan,extractStagedSubjects} from '../utils/vectorPromptPlanner';
import {localDirectorEnabled,openLocalDirectorSession} from '../utils/localDirectorClient';
import {VectorCanvasBackdropControls} from './VectorCanvasBackdropControls';
import {vectorCanvasBackdropFill,DEFAULT_VECTOR_CUSTOM_BACKDROP,type VectorCanvasBackdrop} from '../utils/vectorCanvasBackdrop';
import {useVectorCanvasPick} from './useVectorCanvasPick';
import {vectorCanvasSoloIndex,vectorCanvasVisibleRows} from '../utils/vectorCanvasSolo';
import {VectorCanvasKeyHelp} from "./VectorCanvasKeyHelp";
import {isVectorCanvasHelpKey,vectorCanvasPathDirection,vectorCanvasRelativePath} from "../utils/vectorCanvasKeys";
import {VectorAnchorConvertPanel} from './VectorAnchorConvertPanel';
import {VectorComparisonViewport,VectorComparisonPreview} from './VectorTreatmentComparison';
import {VectorCandidateStructure} from './VectorCandidateStructure';
import {cancelVectorComparison,retryableVectorVariant,runVectorComparison,vectorComparisonSlots,type VariantState} from '../utils/vectorVariantComparison';
import { VectorAppearanceCopyPanel } from './VectorAppearanceCopyPanel';
import { VectorForgeBriefControls } from './VectorForgeBriefControls';
import { DEFAULT_VECTOR_DESIGN_BRIEF, freezeVectorDesignBrief, vectorGenerationReferenceColors, type VectorDesignBrief } from '../utils/vectorDesignBrief';
import { VectorInnerShadowControls } from './VectorInnerShadowControls';
import { VectorInnerLightingFilter } from './VectorInnerLightingFilter';
import { VectorCornerRadiusControls } from './VectorCornerRadiusControls';
import {VectorClipLinkPanel} from './VectorClipLinkPanel';
import {VectorPathOutlinePanel} from './VectorPathOutlinePanel';
import {reverseVectorPath,reversedVectorAnchor} from '../utils/vectorPathDirection';
import {insertVectorAnchorAtPercent} from '../utils/vectorPreciseSegment';
import {VectorStrokeOutlinePanel} from './VectorStrokeOutlinePanel';
import {initializeOutline,prepareOutlineEdit,setOutlineFlag,vectorPathEditable,visibleOutlineRows} from '../utils/vectorPathOutline';
import {VectorGroupsPanel} from './VectorGroupsPanel';
import {reconcileGroupedArtwork} from '../utils/vectorGroup';
import {visibleVectorPaint} from '../utils/vectorPaintExtent';
import { VectorForgeRecoveryPanel, useVectorForgeRecovery } from './VectorForgeRecoveryPanel';
import {VectorPaintLayers} from './VectorPaintLayers';
import {VectorPaintStackControls} from './VectorPaintStackControls';
import {VectorRecolorPanel} from './VectorRecolorPanel';
import {promoteVectorPaintStack} from '../utils/vectorPaintStack';
import { VectorForgePathClipboardPanel } from './VectorForgePathClipboardPanel';
import { VectorPathRepairPanel } from './VectorPathRepairPanel';
import { VectorStraightRepairPanel } from './VectorStraightRepairPanel';
import { VectorKnifePanel } from './VectorKnifePanel';
import { VectorArtboardArrangementPanel } from './VectorArtboardArrangementPanel';
import { VectorNamedArtboardsPanel } from './VectorNamedArtboardsPanel';
import { namedArtboardGuide,preserveVectorArtboards } from '../utils/vectorNamedArtboards';
import type { RepeatGhost } from '../utils/vectorRepeat';
import { VectorForgePngTracePanel } from './VectorForgePngTracePanel';
import {isVectorClipLinked,remapVectorClips,replaceVectorPathsPreservingClips,vectorClipPlan} from '../utils/vectorClip';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {VectorGlowControls,VectorGlowFilter} from './VectorGlowControls';
import {VectorShadowControls,VectorShadowFilter} from './VectorShadowControls';
import {VectorLightingFilter} from './VectorLightingFilter';
import {VectorPathAppearanceControls} from './VectorPathAppearanceControls';
import {vectorPathAppearanceProps,VECTOR_BLEND_ISOLATION_PROPS} from '../utils/vectorPathAppearance';
import {vectorPathEffect} from '../utils/vectorPathEffects';
import type { FormEvent, PointerEvent } from 'react';
import { VectorPaletteHarmonyPanel } from './VectorPaletteHarmonyPanel';
import { VectorGradientPaint, VectorGradientControls } from './VectorGradientControls';
import { VectorGraphicLibraryPanel } from './VectorGraphicLibraryPanel';
import { importSvgToVectorGraphic } from '../utils/vectorSvgImport';
import { openVectorPathAt, closeVectorPathAt, joinVectorPaths, moveVectorHandle, type VectorHandleMode } from '../utils/vectorPathOps';
import { VECTOR_TREATMENTS, treatedVectorPrompt, type VectorTreatment } from '../utils/vectorTreatment';
import { VectorPrimitivePanel } from './VectorPrimitivePanel';
import { VectorForgePresetsPanel } from './VectorForgePresetsPanel';
import { artboardGuide, type ArtboardSpec } from '../utils/vectorForgePresets';
import { VectorLayoutPanel } from './VectorLayoutPanel';
import { VectorStrokeControls } from './VectorStrokeControls';
import { vectorStrokeProps } from '../utils/vectorStroke';
import { offsetVectorPolygon } from '../utils/vectorOffset';
import { useVectorViewport } from './useVectorViewport';
import { VectorViewportControls } from './VectorViewportControls';
import { VectorSnapGuides } from './VectorSnapGuides';
import { VectorAnchorLassoOverlay } from './VectorAnchorLassoOverlay';
import { useVectorAnchorLasso } from './useVectorAnchorLasso';
import { useVectorLassoMove } from './useVectorLassoMove';
import { VECTOR_LINKED_ANCHOR_MOVE_MESSAGE } from '../utils/vectorLassoMove';
import { useVectorMeasure } from './useVectorMeasure';
import { VectorMeasureOverlay, VectorMeasureReadout } from './VectorMeasureOverlay';
import { snapVectorMeasurePoint } from '../utils/vectorMeasure';
import { useVectorMarquee } from './useVectorMarquee';
import { VectorMarqueeOverlay } from './VectorMarqueeOverlay';
import { browserVectorGuideAnchors, vectorGuideMarqueeCandidates } from '../utils/vectorCanvasGuideClip';
import { snapVectorAnchor, type SnapGuide } from '../utils/vectorSnapping';
import { VectorForgeDocumentPanel } from './VectorForgeDocumentPanel';
import { VectorForgeSvgExportPanel } from './VectorForgeSvgExportPanel';
import { VectorTextToolPanel } from './VectorTextToolPanel';
import {VECTOR_TEXT_FONT_STACK} from '../utils/vectorPointTextModel';
import { useVectorPen } from './useVectorPen';
import { useVectorPencil } from './useVectorPencil';
import { useVectorDirectMove } from './useVectorDirectMove';
import { applyVectorGroupMove, vectorGroupMovePlan } from '../utils/vectorGroupMove';
import { useVectorDirectTransform } from './useVectorDirectTransform';
import { VectorDirectTransformHandles } from './VectorDirectTransformHandles';
import { useVectorDragShape } from './useVectorDragShape';
import type { ShapeDragMode } from '../utils/vectorDragShape';
import { VectorPointInspector } from './VectorPointInspector';
import {moveVectorLassoAnchors} from '../utils/vectorLassoMove';
import { VectorTransformPanel } from './VectorTransformPanel';
import { VectorBooleanPanel } from './VectorBooleanPanel';
import { VectorSymmetryPanel } from './VectorSymmetryPanel';
import { useVectorHistory } from './useVectorHistory';
import type { VectorSelection } from '../utils/vectorHistory';
import { VectorPathArcPanel } from './VectorPathArcPanel';
import { generateVectorGraphic, validateVectorGraphic, replaceVectorContour, vectorContours, MAX_VECTOR_COMPOUND_NODES, moveVectorPoint, moveVectorPath, pathData, splitVectorSegment, vectorDataUrl, type VectorGraphic, type VectorPath, type VectorGenerationPhase, type VectorRevisionMode } from '../utils/vectorForge';

type Marker = { node:number; kind:'node'|'in'|'out'; x:number; y:number };
const anchorCoordinate=(n:number)=>String(Number(n.toFixed(2)));
const button='rounded-md border border-white/20 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-40';
const prepareArtworkEdit=(previous:VectorGraphic|undefined,next:VectorGraphic|undefined)=>
  prepareOutlineEdit(previous,reconcileGroupedArtwork(previous,preserveLiveCompounds(previous,preserveVectorArtboards(previous,next))));
const field='rounded-md border border-white/20 bg-[#12151c] px-3 py-2 text-sm w-full';

export function VectorForgeDialog({initial,onClose,onApply}:{initial?:VectorGraphic;onClose:()=>void;onApply:(graphic:VectorGraphic,replacing:boolean)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const svg=useRef<SVGSVGElement>(null);
  const undoButton=useRef<HTMLButtonElement>(null);
  const redoButton=useRef<HTMLButtonElement>(null);
  const pendingHistoryFocus=useRef<'undo'|'redo'|null>(null);
  const canvasKeyHelpId=useId();
  const canvasKeyButton=useRef<HTMLButtonElement>(null);
  const canvasKeyFrom=useRef<'canvas'|'button'>('button');
  const [canvasKeyHelp,setCanvasKeyHelp]=useState(false);
  const closeCanvasKeyHelp=()=>{
    setCanvasKeyHelp(false);
    (canvasKeyFrom.current==='canvas'?svg.current:canvasKeyButton.current)?.focus({preventScroll:true});
  };
  const request=useRef<AbortController|null>(null);
  const drag=useRef<(Marker&{pointerId:number;screenX:number;screenY:number})|null>(null);
  const [prompt,setPrompt]=useState('');
  const [generationEngine,setGenerationEngine]=useState<'offline'|'local-model'>('offline');
  const [designBrief,setDesignBrief]=useState(DEFAULT_VECTOR_DESIGN_BRIEF);
  const [treatment,setTreatment]=useState<VectorTreatment>('clean');
  const [compare,setCompare]=useState(false);
  // Retries use the same brief/model, held only in this dialog's memory.
  const comparison=useRef<{brief:string;model:string;designBrief:Readonly<VectorDesignBrief>;slots:readonly VariantState<VectorGraphic>[]} | null>(null);
  const [variants,setVariants]=useState<readonly VariantState<VectorGraphic>[]>([]);
  const clearComparison=()=>{comparison.current=null;setVariants([]);};
  const [draftStep,setDraftStep]=useState('');
  const [revisePrompt,setRevisePrompt]=useState('');
  const [revisionMode,setRevisionMode]=useState<VectorRevisionMode>('shape');
  const [model,setModel]=useState(()=>{try{return sessionStorage.getItem('kinocraft_vector_model')??'';}catch{return '';}});
  const [recolorOpen,setRecolorOpen]=useState(false);
  const [repeatGhosts,setRepeatGhosts]=useState<RepeatGhost[]>([]);
  const gesture=useRef<{token:string;source:'drag'|'width'|'pen'|'opacity'}|null>(null);
  const opacityCanceled=useRef(false);
  const gestureCount=useRef(0);
  const history=useVectorHistory<VectorGraphic|undefined>({graphic:initializeOutline(initial),selection:{path:0,node:0,contour:0}},60,()=>{
    if(gesture.current?.source==='opacity')opacityCanceled.current=true;
    gesture.current=null;drag.current=null;setSnapGuides([]);
  });
  const {graphic,selection}=history.state.now;
  const [selectedTextId,setSelectedTextId]=useState<string>();
  useEffect(()=>{if(selectedTextId&&!graphic?.texts?.some(t=>t.id===selectedTextId))setSelectedTextId(undefined);},[graphic,selectedTextId]);
  const {dispatch}=history;
  useEffect(()=>{
    const action=pendingHistoryFocus.current;
    if(!action)return;
    pendingHistoryFocus.current=null;
    const before=action==='undo'?undoButton.current:redoButton.current;
    const alternative=action==='undo'?redoButton.current:undoButton.current;
    if(!before?.disabled)return;
    if(document.activeElement!==before&&document.activeElement!==document.body)return;
    if(alternative&&!alternative.disabled)alternative.focus({preventScroll:true});
    else svg.current?.focus({preventScroll:true});
  },[history.state]);
  const selected=selection.path??0,activeNode=selection.node??0,activeContour=selection.contour??0;
  const setGraphic=(action:VectorGraphic|undefined|((g:VectorGraphic|undefined)=>VectorGraphic|undefined))=>
    dispatch({type:'update',token:gesture.current?.token,apply:old=>({...old,graphic:prepareArtworkEdit(old.graphic,typeof action==='function'?action(old.graphic):action)})});
  const select=(selection:Partial<VectorSelection>)=>dispatch({type:'select',selection});
  const commitGraphicAt=(graphic:VectorGraphic,path:number)=>dispatch({type:'update',apply:old=>{
    const next=prepareArtworkEdit(old.graphic,graphic);
    return next===old.graphic?old:{graphic:next,selection:{path,node:0,contour:0}};
  }});
  const toggleOutline=(id:string,flag:'hidden'|'locked',value:boolean)=>{
    directMove.cancel();directTransform.cancel();lassoMove.cancel();lasso.cancelDraft();drag.current=null;setSnapGuides([]);
    dispatch({type:'update',apply:old=>old.graphic?{...old,graphic:setOutlineFlag(old.graphic,id,flag,value)}:old});
  };
  const setSelected=(path:number)=>select({path,contour:0});
  const setActiveNode=(node:number)=>select({node});
  const setActiveContour=(contour:number)=>select({contour});
  function finishGesture(source:'drag'|'width'|'pen'|'opacity',commit:boolean){
    const current=gesture.current;
    if(current?.source!==source)return;
    gesture.current=null;
    dispatch({type:commit?'commit':'cancel',token:current.token});
  }
  function beginGesture(source:'drag'|'width'|'pen'|'opacity'){
    if(gesture.current?.source===source)return;
    if(gesture.current)finishGesture(gesture.current.source,true);
    const token=`${source}:${++gestureCount.current}`;
    gesture.current={token,source};dispatch({type:'begin',token});
  }
  const [handleMode,setHandleMode]=useState<VectorHandleMode>('corner');
  const [joinChoice,setJoinChoice]=useState('');
  const [svgPending,setSvgPending]=useState(false);
  const [assetError,setAssetError]=useState('');
  const [offsetDistance,setOffsetDistance]=useState('20');
  const [artboard,setArtboard]=useState<ArtboardSpec|null>(null);
  // null explicitly selects legacy guide; undefined/default selects the first
  // saved document board. A deleted active board falls back safely after Undo.
  const [namedArtboardId,setNamedArtboardId]=useState<string|null|undefined>(initial?.artboards?.[0]?.id);
  const activeNamedArtboard=namedArtboardId===null?undefined:
    graphic?.artboards?.find(b=>b.id===namedArtboardId)??graphic?.artboards?.[0];
  const guide=activeNamedArtboard?namedArtboardGuide(activeNamedArtboard):artboard?artboardGuide(artboard):null;
  const [snap,setSnap]=useState(false);
  const [snapGuides,setSnapGuides]=useState<SnapGuide[]>([]);
  const [busy,setBusy]=useState(false);
  const viewport=useVectorViewport({svg,enabled:!busy&&!svgPending,frame:guide?.frame});
  function snapPoint(raw:readonly [number,number], bypass:boolean, nodeIndex?:number):[number,number]{
    const matrix=svg.current?.getScreenCTM();
    if(!matrix||!snap||bypass){setSnapGuides([]);return [raw[0],raw[1]];}
    const anchors=graphic?.paths.flatMap((path,pathIndex)=>path.hidden||(soloIndex!==undefined&&pathIndex!==soloIndex)?[]:vectorContours(path).flat().map((node,i)=>({x:node.x,y:node.y,pathIndex,nodeIndex:i})))??[];
    const result=snapVectorAnchor({x:raw[0],y:raw[1]},{matrix,anchors,artboard:guide?.frame??true,safeArea:guide?.safe,grid:50,exclude:nodeIndex===undefined?undefined:{pathIndex:selected,nodeIndex:rings.slice(0,contour).reduce((count,nodes)=>count+nodes.length,0)+nodeIndex}});
    setSnapGuides(result.guides);return [result.point.x,result.point.y];
  }
  const [error,setError]=useState('');
  const [newPath,setNewPath]=useState(false);
  const [soloRequested,setSoloRequested]=useState(false);
  const [backdrop,setBackdrop]=useState<VectorCanvasBackdrop>('editor');
  const [customBackdrop,setCustomBackdrop]=useState(DEFAULT_VECTOR_CUSTOM_BACKDROP);
  const backdropFill=vectorCanvasBackdropFill(backdrop,customBackdrop);
  const [canvasTool,setCanvasTool]=useState<'edit'|'move'|'groupMove'|'transform'|'measure'|'marquee'|'pencil'|'anchorLasso'|ShapeDragMode>('edit');
  const [brushColor,setBrushColor]=useState('#66e0c2');
  const [brushWidth,setBrushWidth]=useState(8);
  const [brushSmoothing,setBrushSmoothing]=useState(0.4);
  const activeCanvasTool=viewport.hand?'hand':newPath?'pen':canvasTool;
  const groupMoveTool=activeCanvasTool==='groupMove';
  const moveTool=activeCanvasTool==='move'||groupMoveTool;
  const transformTool=activeCanvasTool==='transform';
  const measureTool=activeCanvasTool==='measure';
  const pencilTool=activeCanvasTool==='pencil';
  const lassoTool=activeCanvasTool==='anchorLasso';
  const [lassoSelection,setLassoSelection]=useState<{path:VectorPath;index:number;contour:number;ids:readonly number[]}|null>(null);
  const marqueeTool=activeCanvasTool==='marquee';
  const [marqueeSelection,setMarqueeSelection]=useState<{source:VectorGraphic;ids:number[]}|null>(null);
  const [groupMoveSelection,setGroupMoveSelection]=useState<{source:VectorGraphic;ids:number[]}|null>(null);
  const shapeMode=activeCanvasTool==='rectangle'||activeCanvasTool==='ellipse'?activeCanvasTool:null;
  const [replacing,setReplacing]=useState(Boolean(initial));
  const recovery=useVectorForgeRecovery(history.state.pending?history.state.pending.before.graphic:graphic,initial,!busy&&!svgPending);
  const path=graphic?.paths[selected];
  const pathEditable=vectorPathEditable(path)&&!path?.liveCompound;
  const canvasEditable=pathEditable&&!path?.hidden;
  const visiblePaths=graphic?visibleOutlineRows(graphic.paths):[];
  const canSoloTool=activeCanvasTool==='edit'||activeCanvasTool==='hand';
  const soloIndex=vectorCanvasSoloIndex(graphic?.paths,selected,soloRequested,canSoloTool);
  const soloAvailable=vectorCanvasSoloIndex(graphic?.paths,selected,true,canSoloTool)!==undefined;
  const canvasRows=vectorCanvasVisibleRows(visiblePaths,soloIndex);
  useEffect(()=>{if(soloRequested&&!soloAvailable)setSoloRequested(false);},[soloAvailable,soloRequested]);
  const clipSource=Boolean(graphic?.clips?.some(c=>c.source===selected));
  const clippedTarget=Boolean(graphic?.clips?.some(c=>c.target===selected));
  const relatedClip=graphic?isVectorClipLinked(graphic,selected):false;
  const rings=path?vectorContours(path):[];
  const contour=activeContour<rings.length?activeContour:0;
  const editNodes=rings[contour]??[];
  const anchorStatusId=useId();
  const [anchorEditNotice,setAnchorEditNotice]=useState<{graphic:VectorGraphic;message:string}|null>(null);
  const anchorClosed=contour>0||Boolean(path?.closed);
  const minimumAnchors=anchorClosed?3:2;
  const anchorGuard=path?.liveCompound?'Expand the compound result or release its original sources before editing anchors.':!pathEditable?'Unlock the path in the outline to edit its anchors.':
    busy||svgPending||history.state.pending?'Finish the current operation before editing anchors.':
    !editNodes[activeNode]?'Select a point on the active contour.':'';
  const insertReason=anchorGuard||(editNodes.length>=48?'This contour has 48 anchors. Delete an anchor before inserting another.':
    path?.contours&&rings.reduce((sum,ring)=>sum+ring.length,0)>=MAX_VECTOR_COMPOUND_NODES?
      'This compound path has reached its anchor limit. Delete an anchor on one of its contours first.':
    !anchorClosed&&activeNode===editNodes.length-1?'The last anchor on an open path has no following segment. Select an earlier anchor.':'');
  const deleteReason=anchorGuard||(editNodes.length<=minimumAnchors?
    (anchorClosed?'A closed contour needs at least 3 anchors.':'An open path needs at least 2 anchors.'):'');
  const [insertPercent,setInsertPercent]=useState('50');
  function changeAnchor(insert:boolean,precise=false){
    if(!path||!graphic||gesture.current||(insert?insertReason:deleteReason))return;
    try{
      const after=insert?(precise?insertVectorAnchorAtPercent(path,activeNode,contour,Number(insertPercent)):splitVectorSegment(path,activeNode,.5,contour)):
        replaceVectorContour(path,contour,editNodes.filter((_,i)=>i!==activeNode));
      if(after===path)throw new Error('The segment could not be split within the artwork bounds. Adjust its handles or select a different segment.');
      const next=prepareArtworkEdit(graphic,{...graphic,paths:graphic.paths.map((part,i)=>i===selected?after:part)});
      if(!next||next===graphic){
        setAnchorEditNotice({graphic,message:'The path prevented this edit. Check whether it is locked or select another path.'});
        return;
      }
      dispatch({type:'update',apply:old=>old.graphic===graphic?{graphic:next,
        selection:{...old.selection,node:insert?activeNode+1:Math.max(0,activeNode-1)}}:old});
      setAnchorEditNotice({graphic:next,message:insert?'Anchor inserted.':'Anchor deleted.'});
    }catch(error){
      setAnchorEditNotice({graphic,message:error instanceof Error?error.message:'Could not edit the selected anchor.'});
    }
  }

  const openCopy=(next:VectorGraphic)=>{setNamedArtboardId(next.artboards?.[0]?.id);setSoloRequested(false);setCanvasTool('edit');viewport.setHand(false);setSnapGuides([]);gesture.current=null;opacityCanceled.current=false;drag.current=null;dispatch({type:'reset',snapshot:{graphic:initializeOutline(next),selection:{path:0,node:0,contour:0}}});setReplacing(false);clearComparison();setNewPath(false);setJoinChoice('');setAssetError('');};
  async function openSvg(file:File){
    if(file.size>256_000){setAssetError('Choose an SVG smaller than 256 KB.');return;}
    setSvgPending(true);setAssetError('');
    try{openCopy(importSvgToVectorGraphic(await file.text(),file.name.replace(/\.svg$/i,'').slice(0,100)||'Imported vector'));}
    catch(e){setAssetError(e instanceof Error?e.message:'The SVG could not be opened.');}
    finally{setSvgPending(false);}
  }
  const pathAction=(operation:()=>void)=>{
    setAssetError('');try{operation();}catch(e){setAssetError(e instanceof Error?e.message:'Could not modify this path.');}
  };
  useEffect(()=>{dialog.current?.showModal();return ()=>{
    const active=request.current;request.current=null;comparison.current=null;active?.abort();
  };},[]);
  function point(event:PointerEvent){
    const root=svg.current;
    const matrix=root?.getScreenCTM();
    if(!root||!matrix)return null;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    return [Math.min(1000,Math.max(0,Math.round(p.x))),Math.min(1000,Math.max(0,Math.round(p.y)))] as const;
  }
  const editPath=(patch:Partial<VectorPath>)=>setGraphic(g=>g&&({...g,paths:g.paths.map((p,i)=>{
    if(i!==selected)return p;
    const next={...p,...patch};
    return next.paintStack?{...next,fill:'none',stroke:'none',width:0,gradient:undefined,strokeStyle:undefined}:next;
  })}));
  const editContour=(nodes:VectorPath['nodes'])=>setGraphic(g=>g&&({...g,paths:g.paths.map((p,i)=>i===selected?replaceVectorContour(p,contour,nodes):p)}));
  const currentRequest=(controller:AbortController)=>request.current===controller;
  function cancelGeneration(reason='Local generation cancelled.'){
    const active=request.current;
    if(!active)return;
    request.current=null;active.abort();
    setBusy(false);setDraftStep('');
    const batch=comparison.current;
    if(batch){
      batch.slots=cancelVectorComparison(batch.slots);
      setVariants(batch.slots);
      setError('');
    }else setError(reason);
  }
  function reportGenerationPhase(controller:AbortController, subject:string){
    return (phase:VectorGenerationPhase)=>{
      if(!currentRequest(controller)||controller.signal.aborted)return;
      switch(phase){
        case 'connecting': setDraftStep(`Checking installed local model for ${subject}…`); break;
        case 'drawing': setDraftStep(`Drawing ${subject}…`); break;
        case 'validating': setDraftStep(`Checking editable artwork for ${subject}…`); break;
        case 'correcting': setDraftStep(`The first response for ${subject} was not usable. Asking the local model to correct it…`); break;
      }
    };
  }
  function beginGeneration(){
    const controller=new AbortController();
    request.current=controller;setBusy(true);setError('');
    const timeout=window.setTimeout(()=>{if(request.current===controller)cancelGeneration('Local generation timed out.');},180000);
    return {controller,finish:()=>{
      window.clearTimeout(timeout);
      if(request.current===controller){request.current=null;setBusy(false);setDraftStep('');}
    }};
  }
  async function runComparison(batch:NonNullable<typeof comparison.current>,only:readonly VectorTreatment[]){
    if(request.current||svgPending||comparison.current!==batch)return;
    const {controller,finish}=beginGeneration();
    try{
      await runVectorComparison({
        slots:batch.slots,only,signal:controller.signal,
        draw:(style,signal)=>generateVectorGraphic(treatedVectorPrompt(batch.brief,style),batch.model,signal,undefined,batch.designBrief,
          reportGenerationPhase(controller,VECTOR_TREATMENTS[style].label.toLowerCase())),
        identical:(a,b)=>{
          // Layer/title names do not make two visually equivalent alternatives distinct.
          const anonymous=(g:VectorGraphic)=>vectorDataUrl({...g,title:'Variant',description:undefined,
            paths:g.paths.map(p=>({...p,name:'Path'}))});
          return anonymous(a)===anonymous(b);
        },
        publish:next=>{
          if(request.current!==controller||comparison.current!==batch)return;
          batch.slots=next;setVariants(next);
        },
      });
    }finally{finish();}
  }
  function retryVariant(style:VectorTreatment){
    const batch=comparison.current;
    const slot=batch?.slots.find(item=>item.treatment===style);
    if(batch&&slot&&retryableVectorVariant(slot.kind))void runComparison(batch,[style]);
  }
  async function generate(event:FormEvent, revise=false){
    event.preventDefault();
    if(request.current||svgPending||(revise&&(!graphic||!pathEditable||!path||newPath||path.contours||relatedClip)))return;
    if(!revise&&generationEngine==='offline'){
      clearComparison();
      setError('');
      try {
        // Qwen routing: when the local director is enabled, Qwen plans
        // composition (subject position/scale/depth) and the engine
        // draws from that plan; any failure falls back to rule staging.
        let plan=null;
        if(localDirectorEnabled()){
          const session=openLocalDirectorSession([prompt],()=>{},4*60*1000);
          try{
            const subjects=extractStagedSubjects(prompt).map(v=>v.subject);
            const reply=await session.review([{engine:'vector-forge',requestId:'vector-forge:composition-plan',sceneId:'vector-forge-prompt',
              context:{prompt:prompt.slice(0,1500),subjects,instruction:'Plan a professional flat vector illustration composition. For each subject give centre x,y as frame fractions 0-1, scale 0.4-2.2 relative to a normal slot, and depth sky|far|mid|foreground. Respect position words in the prompt (upper-left, foreground, lower third). Keep the hero grounded, nothing hiding the hero, believable scale, layered depth, breathing room, no subject cropped by the frame edge unless it is foreground framing. Anchorage is mandatory: houses sit on ground/bank, chimneys break the roof slope, bridge piers end at the waterline with reflection below, never long stilts, deck ends land on banks, supporting subjects stay smaller than the hero, cloud mass stays in its sky corner and never covers half the sky, foreground framing stays low so water/ground reads, trees root at ground level. One focal hero, supporting subjects smaller, depth order sky then far then mid then foreground. Scale adjectives are instructions: enormous/huge/massive subjects get scale above 1.3, small/tiny below 0.8. Reflections and ripples belong inside the water plane only, never on land or banks. Prefer one smooth sky gradient over flat colour bands, and tall rising cloud masses over horizontal blobs. Assign depth so value reads: far subjects lighter and cooler, foreground deeper and larger, hero at mid depth with the strongest contrast; keep warm light against cool shadow and leave quiet negative space around the focal hero. Use ONLY the listed subjects, which come from the prompt: invent nothing, add no decoration, halo, smoke, lamps, birds, path, texture marks or extra trees unless the prompt itself asks for them. Follow the prompt literally: its stated positions, colours, counts and aspect ratio outrank your taste. Before answering, check every subject: right place, right relative size, grounded, not hiding the hero, nothing floating, nothing cropped wrongly; if any check fails, fix the plan, do not explain.'},
              allowedActions:{correction:{subjects:'array of {subject,x,y,scale,depth} using only the listed subjects'}}} ]);
            plan=parseVectorCompositionPlan(reply);
          }catch{plan=null;}finally{session.close();}
        }
        const result=generateOfflineVectorFromPrompt(prompt,plan);
        openCopy(result.graphic);
      }catch(e){
        setError(e instanceof Error?e.message:'Could not interpret the offline illustration prompt.');
      }
      return;
    }
    try{sessionStorage.setItem('kinocraft_vector_model',model.trim());}catch{/* Optional preference. */}
    if(compare&&!revise){
      const slots=vectorComparisonSlots<VectorGraphic>(treatment);
      const batch={brief:prompt,model,designBrief:freezeVectorDesignBrief(designBrief),slots};
      comparison.current=batch;setVariants(slots);
      await runComparison(batch,slots.map(slot=>slot.treatment));
      return;
    }
    clearComparison();
    const {controller,finish}=beginGeneration();
    try{
      if(revise&&graphic&&path){
        const result=await generateVectorGraphic(revisePrompt,model,controller.signal,{graphic,index:selected,mode:revisionMode},undefined,
          reportGenerationPhase(controller,'the selected path'));
        if(currentRequest(controller)&&!controller.signal.aborted){
          dispatch({type:'update',apply:current=>{
            // The reply was generated from this exact drawing and focused path. Catch
            // even a queued selection or artwork update in the same React render.
            if(current.graphic!==graphic||(current.selection.path??0)!==selected)return current;
            const next=prepareArtworkEdit(current.graphic,result);
            return next===current.graphic?current:{graphic:next,selection:{...current.selection,node:0}};
          }});
        }
      }else{
        const brief=treatment==='clean'?prompt:treatedVectorPrompt(prompt,treatment);
        const result=await generateVectorGraphic(brief,model,controller.signal,undefined,designBrief,
          reportGenerationPhase(controller,'your illustration'));
        if(currentRequest(controller)&&!controller.signal.aborted)openCopy(result);
      }
    }catch(e){
      if(request.current===controller)setError(e instanceof Error?e.message:'Could not generate the drawing.');
    }finally{finish();}
  }
  function startPath(){
    setCanvasTool('edit');viewport.setHand(false);
    if((graphic?.paths.length??0)>=MAX_VECTOR_PATHS)return;
    const next:VectorPath={name:'Drawn path '+((graphic?.paths.length??0)+1),nodes:[],closed:false,fill:'none',stroke:'#66e0c2',width:8};
    beginGesture('pen');setSelected(graphic?.paths.length??0);setActiveNode(0);setNewPath(true);
    setGraphic(g=>g?{...g,paths:[...g.paths,next]}:{title:'Original vector',paths:[next]});
  }
  const pen=useVectorPen({
    enabled:activeCanvasTool==='pen'&&!busy&&!svgPending&&Boolean(path),nodes:path?.nodes??[],
    snapAnchor:(p,event)=>snapPoint(p,event.altKey),
    onNodes:nodes=>{editPath({nodes});setActiveNode(Math.max(0,nodes.length-1));},
    onFinish:()=>{finishGesture('pen',true);setNewPath(false);},
    onCancel:()=>{finishGesture('pen',false);setNewPath(false);},
  });
  const groupIds=groupMoveSelection?.source===graphic?groupMoveSelection?.ids??[]:[];
  const moveTargets=groupMoveTool
    ? groupIds.flatMap(id=>graphic?.paths[id]?[{id,path:graphic.paths[id]}]:[])
     : path&&canvasEditable?[{id:selected,path}]:[];
  const directMove=useVectorDirectMove({
    enabled:moveTool&&!newPath&&!busy&&!svgPending&&!viewport.hand&&moveTargets.length>0,
    targets:moveTargets,
    onCommit:edits=>{
      if(groupMoveTool){
        if(!graphic||groupMoveSelection?.source!==graphic)return;
        const after=applyVectorGroupMove(graphic,groupIds,edits);
        if(!after)return;
        const next=prepareArtworkEdit(graphic,after);
        if(!next||next===graphic)return;
        dispatch({type:'update',apply:old=>old.graphic===graphic?{...old,graphic:next}:old});
        setGroupMoveSelection({source:next,ids:groupIds});
        return;
      }
      const edit=edits[0];
      if(!edit)return;
      setGraphic(g=>g&&g.paths[edit.id]===edit.before?{...g,paths:g.paths.map((p,i)=>i===edit.id?edit.after:p)}:g);

    },
  });
  const directTransform=useVectorDirectTransform({
    enabled:transformTool&&canvasEditable&&!busy&&!svgPending,path:canvasEditable?path:undefined,
    onCommit:(before,after)=>{
      setGraphic(g=>g&&g.paths[selected]===before?{...g,paths:g.paths.map((p,i)=>i===selected?after:p)}:g);

    },
  });
  const lassoScope=useMemo(()=>({path,selected,contour}),[path,selected,contour]);
  const lassoIds=lassoSelection&&lassoSelection.path===path&&lassoSelection.index===selected&&lassoSelection.contour===contour?lassoSelection.ids:[];
  const lasso=useVectorAnchorLasso({
    enabled:lassoTool&&canvasEditable&&!busy&&!svgPending,scope:lassoScope,
    anchors:editNodes.map((point,id)=>({id,point})),selected:lassoIds,
    onSelect:ids=>{if(path&&canvasEditable)setLassoSelection({path,index:selected,contour,ids});},
    onExit:()=>setCanvasTool('edit'),
  });
  const lassoMove=useVectorLassoMove({
    enabled:lassoTool&&canvasEditable&&!busy&&!svgPending&&!relatedClip,graphic,pathIndex:selected,contour,indices:lassoIds,
    onCommit:(source,index,contour,ids,after)=>{
      if(source.paths[index]?.locked||source.paths[index]?.hidden)return;
      const next=prepareArtworkEdit(source,{...source,paths:source.paths.map((p,i)=>i===index?after:p)});
      if(!next||next===source)return;
      dispatch({type:'update',apply:old=>old.graphic===source?{...old,graphic:next}:old});
      setLassoSelection({path:next.paths[index],index,contour,ids});
    },
  });
  const transformUnitsPerPixel=viewport.view.size/Math.max(1,Math.min(svg.current?.clientWidth||400,svg.current?.clientHeight||400));
  const movedPaths=new Map(directMove.preview.map(item=>[item.id,item.after]));
  const canvasPaintPath=(p:VectorPath,i:number):VectorPath=>
    movedPaths.get(i)??(i!==selected?p:pen.previewNodes?{...p,nodes:pen.previewNodes}:directTransform.preview??lassoMove.preview??p);
  const canvasGraphic=graphic?{...graphic,paths:graphic.paths.map(canvasPaintPath)}:undefined;
  const clipPlan=canvasGraphic?vectorClipPlan(canvasGraphic,'forge-preview',pathData):undefined;
  function chooseCanvasTool(next:'move'|'transform'|'measure'|'marquee'|'pencil'|'anchorLasso'|ShapeDragMode){
    if(newPath)return;
    viewport.setHand(false);setSnapGuides([]);
    const tool=canvasTool===next?'edit':next;
    setCanvasTool(tool);
  }
  const shape=useVectorDragShape({
    mode: !busy&&!svgPending&&(graphic?.paths.length??0)<MAX_VECTOR_PATHS?shapeMode:null,
    snapStart:(p,event)=>{const [x,y]=snapPoint([p.x,p.y],event.altKey);return {x,y};},
    onAdd:added=>{
      setJoinChoice('');
      dispatch({type:'update',apply:old=>{
        const path=old.graphic?.paths.length??0;
        if(path>=MAX_VECTOR_PATHS)return old;
        const graphic=old.graphic?{...old.graphic,paths:[...old.graphic.paths,added]}:{title:'New vector graphic',paths:[added]};
        return {graphic:prepareArtworkEdit(old.graphic,graphic),selection:{path,node:0,contour:0}};
      }});
    },
    onExit:()=>{setCanvasTool('edit');setSnapGuides([]);},
  });
  const measureAnchors=useMemo(()=>measureTool?browserVectorGuideAnchors(graphic):[],[graphic,measureTool]);
  const measure=useVectorMeasure({
    enabled:measureTool&&!busy&&!svgPending,
    resolvePoint:(point,event)=>{
      const matrix=svg.current?.getScreenCTM();
      return event.altKey||!matrix?point:snapVectorMeasurePoint(point,measureAnchors,matrix);
    },
  });
  const marqueePaths=useMemo(()=>marqueeTool?vectorGuideMarqueeCandidates(graphic):[],[graphic,marqueeTool]);
  const selectedMarquee=marqueeSelection&&marqueeSelection.source===graphic?marqueeSelection.ids:[];
  const groupPlan=marqueeTool?vectorGroupMovePlan(graphic,selectedMarquee):undefined;
  const groupBlocked=Boolean(groupPlan?.ids.some(id=>graphic?.paths[id]?.locked));
  function startGroupMove(){
    if(!graphic||!groupPlan||groupPlan.ids.length<2||groupBlocked)return;
    setGroupMoveSelection({source:graphic,ids:groupPlan.ids});
    setCanvasTool('groupMove');setSnapGuides([]);
  }
  const marquee=useVectorMarquee({
    enabled:marqueeTool&&!busy&&!svgPending, paths:marqueePaths, selected:selectedMarquee,
    onSelect:ids=>{if(graphic)setMarqueeSelection({source:graphic,ids});},
  });
  const pencil=useVectorPencil({
    style:{stroke:brushColor,width:brushWidth,smoothing:brushSmoothing},
    enabled:pencilTool&&!busy&&!svgPending&&(graphic?.paths.length??0)<MAX_VECTOR_PATHS,
    onExit:()=>setCanvasTool('edit'),
    onAdd:added=>{
      setJoinChoice('');
      dispatch({type:'update',apply:old=>{
        const path=old.graphic?.paths.length??0;
        if(path>=MAX_VECTOR_PATHS)return old;
        const graphic=old.graphic?{...old.graphic,paths:[...old.graphic.paths,added]}:{title:'New vector graphic',paths:[added]};
        return {graphic,selection:{path,node:0,contour:0}};
      }});
    },
  });
  useEffect(()=>{if(shapeMode||measureTool||marqueeTool||pencilTool||lassoTool)svg.current?.focus({preventScroll:true});},[shapeMode,measureTool,marqueeTool,pencilTool,lassoTool]);
  function cancelCanvasTool(){
    setSnapGuides([]);
    if(viewport.hand){viewport.setHand(false);return true;}
    if(directTransform.cancel()||directMove.cancel())return true;
    if(lassoTool){if(!lassoMove.cancel()&&!lasso.cancel())setCanvasTool('edit');return true;}
    if(pencilTool){if(!pencil.cancel())setCanvasTool('edit');return true;}
    if(measureTool){if(!measure.cancel())setCanvasTool('edit');return true;}
    if(marqueeTool){
      if(marquee.cancel())return true;
      if(selectedMarquee.length){setMarqueeSelection(null);return true;}
      setCanvasTool('edit');return true;
    }
    if(shapeMode){if(!shape.cancel())setCanvasTool('edit');return true;}
    if(activeCanvasTool==='pen'){pen.cancel();return true;}
    if(moveTool||transformTool){setCanvasTool('edit');return true;}
    return false;
  }
  const pathNavigationEnabled=activeCanvasTool==='edit'&&!busy&&!svgPending&&!history.state.pending&&visiblePaths.length>0;
  const [keyboardPathNotice,setKeyboardPathNotice]=useState<{index:number;name:string}|null>(null);
  const canvasPickEnabled=activeCanvasTool==='edit'&&!busy&&!svgPending&&!history.state.pending;
  const canvasPick=useVectorCanvasPick({enabled:canvasPickEnabled,drawing:graphic,selected,
    onSelect:index=>{setSelected(index);setActiveNode(0);setJoinChoice('');}});
  function sampleMarkerDrag(event:PointerEvent<SVGSVGElement>){
    const m=drag.current;
    if(!m||m.pointerId!==event.pointerId||!canvasEditable||busy||
      (m.screenX===event.clientX&&m.screenY===event.clientY))return;
    const p=point(event);
    if(!p)return;
    m.screenX=event.clientX;m.screenY=event.clientY;
    if(m.kind==='node'||handleMode==='corner'){
      const next=m.kind==='node'?snapPoint(p,event.altKey,m.node):p;
      setGraphic(g=>g&&moveVectorPoint(g,selected,m.node,m.kind,next[0],next[1],contour));
    }else if(path){
      const side=m.kind;
      pathAction(()=>editContour(moveVectorHandle({...path,nodes:editNodes},m.node,side,[p[0],p[1]],handleMode).nodes));
    }
  }
  const markers:Marker[]=editNodes.flatMap((n,i):Marker[]=>[
    {node:i,kind:'node',x:n.x,y:n.y},
    ...(i===activeNode?(['in','out'] as const).flatMap(kind=>n[kind]?[{node:i,kind,x:n[kind]![0],y:n[kind]![1]}]:[]):[]),
  ]);
  const ready=Boolean(graphic&&(graphic.paths.length||graphic.texts?.length)&&graphic.paths.every(p=>p.nodes.length>=(p.closed?3:2)));
  return <dialog ref={dialog} aria-label="Vector Forge" onKeyDown={e=>{if(e.key==='Escape'&&(measureTool||marqueeTool||lassoTool)&&cancelCanvasTool()){e.preventDefault();e.stopPropagation();return;}if(!newPath&&!busy&&!svgPending)history.onKeyDown(e);}} onCancel={e=>{e.preventDefault();if(!cancelCanvasTool())onClose();}} className="m-auto max-h-[94vh] w-[min(920px,96vw)] rounded-xl bg-[#1a1e27] text-white p-5 border border-white/15 backdrop:bg-black/75 overflow-auto">
    <header className="flex justify-between gap-3 items-center mb-4"><h2 className="text-xl font-semibold">Vector Forge</h2><div className="flex flex-wrap gap-2">
      <button ref={undoButton} type="button" className={button} disabled={!history.canUndo||newPath||busy||svgPending} onClick={event=>{
        if(directTransform.cancel()||directMove.cancel()||shape.cancelDraft()||pencil.cancelDraft()||marquee.cancel()||lassoMove.cancel()||lasso.cancelDraft())return;
        pendingHistoryFocus.current=event.detail===0?'undo':null;
        if(gesture.current){finishGesture(gesture.current.source,false);drag.current=null;setSnapGuides([]);}else dispatch({type:'undo'});
      }}>Undo vector edit</button>
      <button ref={redoButton} type="button" className={button} disabled={!history.canRedo||newPath||busy||svgPending} onClick={event=>{
        pendingHistoryFocus.current=event.detail===0?'redo':null;dispatch({type:'redo'});
      }}>Redo vector edit</button>
      <button type="button" className={button} onClick={onClose}>Close</button>
    </div></header>
    <div className="grid gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div>
        <VectorViewportControls view={viewport.view} hand={viewport.hand} disabled={busy||svgPending} onHand={next=>{if(next)setCanvasTool('edit');setSnapGuides([]);viewport.setHand(next);}} onZoom={viewport.zoom} onFit={viewport.fit} onReset={viewport.reset}/>
        <div role="group" aria-label="Hand drawing tools" className="my-2 rounded-lg border border-teal-300/30 bg-teal-300/5 p-2">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs font-semibold mr-1">✏️ Hand drawing</span>
            <button className={button} type="button" aria-pressed={pencilTool} disabled={busy||svgPending||newPath||(graphic?.paths.length??0)>=MAX_VECTOR_PATHS} onClick={()=>chooseCanvasTool('pencil')}>Pencil — draw freehand</button>
            <button className={button} type="button" aria-pressed={activeCanvasTool==='pen'} disabled={busy||svgPending||(graphic?.paths.length??0)>=MAX_VECTOR_PATHS} onClick={startPath}>Pen — click anchors, drag curves</button>
            <button className={button} type="button" aria-pressed={shapeMode==='rectangle'} disabled={busy||svgPending||newPath} onClick={()=>chooseCanvasTool('rectangle')}>Rectangle</button>
            <button className={button} type="button" aria-pressed={shapeMode==='ellipse'} disabled={busy||svgPending||newPath} onClick={()=>chooseCanvasTool('ellipse')}>Ellipse</button>
            <button className={button} type="button" aria-pressed={activeCanvasTool==='edit'} disabled={busy||svgPending||newPath} onClick={()=>{setCanvasTool('edit');setSnapGuides([]);}}>Select / edit anchors</button>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
            <label>Brush colour <input aria-label="Brush colour" type="color" value={brushColor} onChange={e=>setBrushColor(e.target.value)}/></label>
            <label>Brush width {brushWidth} <input aria-label="Brush width" type="range" min={1} max={40} step={1} value={brushWidth} onChange={e=>setBrushWidth(+e.target.value)}/></label>
            <label>Smoothing {Math.round(brushSmoothing*100)}% <input aria-label="Brush smoothing" type="range" min={0} max={1} step={0.05} value={brushSmoothing} onChange={e=>setBrushSmoothing(+e.target.value)}/></label>
            <span className="text-white/60">Mouse, touch or stylus on the canvas — every stroke becomes editable anchors. Escape cancels.</span>
          </div>
        </div>
        <div role="group" aria-label="Canvas measurement and selection" className="flex flex-wrap gap-1">
          <button className={button} type="button" aria-pressed={measureTool} disabled={busy||svgPending||newPath} onClick={()=>chooseCanvasTool('measure')}>Measure distance and angle</button>
          <button className={button} type="button" aria-pressed={marqueeTool} disabled={busy||svgPending||newPath||!graphic?.paths.length} onClick={()=>chooseCanvasTool('marquee')}>Select paths with marquee</button>
        </div>
        <div className="relative inline-block">
        <button ref={canvasKeyButton} type="button" className={button} aria-expanded={canvasKeyHelp}
          aria-controls={canvasKeyHelp?canvasKeyHelpId:undefined} onClick={()=>{
            if(canvasKeyHelp){closeCanvasKeyHelp();return;}
            canvasKeyFrom.current='button';setCanvasKeyHelp(true);
          }}>Canvas shortcuts</button>
        {canvasKeyHelp&&<VectorCanvasKeyHelp id={canvasKeyHelpId} tool={activeCanvasTool} onClose={closeCanvasKeyHelp}/>}
        </div>
        <button className={button} type="button" aria-pressed={soloIndex!==undefined} disabled={busy||svgPending||!!history.state.pending||!soloAvailable}
          onClick={()=>{setSoloRequested(value=>!value);setSnapGuides([]);}}>Solo selected path</button>
        {soloIndex!==undefined&&<p role="status" className="text-xs text-white/70">Canvas only: {path?.name}. Other paths and exports are unchanged. Blends may look different without context.</p>}
        <VectorCanvasBackdropControls mode={backdrop} custom={customBackdrop} disabled={busy||svgPending||!!history.state.pending}
          onMode={setBackdrop} onCustom={setCustomBackdrop}/>
        <label className="block text-xs my-2"><input type="checkbox" checked={snap} onChange={e=>{setSnap(e.target.checked);if(!e.target.checked)setSnapGuides([]);}}/> Snap anchors · Alt temporarily bypasses</label>
        <p className="sr-only" role="status" aria-atomic="true">{keyboardPathNotice?.index===selected&&keyboardPathNotice.name===path?.name?`Selected path: ${path.name}`:''}</p>
        <svg ref={svg} aria-label="Vector preview" viewBox={viewport.viewBox} onPointerDownCapture={viewport.down} tabIndex={0} aria-keyshortcuts={'?'+(pathNavigationEnabled?' PageUp PageDown':'')+(activeCanvasTool==='edit'&&canvasEditable&&!relatedClip?' ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Shift+ArrowLeft Shift+ArrowRight':'')}
          onKeyDown={event=>{
            if(isVectorCanvasHelpKey({key:event.key,altKey:event.altKey,ctrlKey:event.ctrlKey,metaKey:event.metaKey,isComposing:event.nativeEvent.isComposing})){
              event.preventDefault();event.stopPropagation();
              if(!event.repeat){canvasKeyFrom.current='canvas';setCanvasKeyHelp(true);}
              return;
            }
            if(canvasKeyHelp&&event.key==='Escape'){event.preventDefault();event.stopPropagation();closeCanvasKeyHelp();return;}
            if(event.key==='Escape'&&cancelCanvasTool()){event.preventDefault();event.stopPropagation();return;}
            if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'&&(directTransform.cancel()||directMove.cancel()||shape.cancelDraft()||pencil.cancelDraft()||marquee.cancel()||lassoMove.cancel()||lasso.cancelDraft())){
              event.preventDefault();event.stopPropagation();return;
            }
            if(pathNavigationEnabled&&event.target===event.currentTarget&&!gesture.current&&!canvasKeyHelp){
              const direction=vectorCanvasPathDirection({key:event.key,altKey:event.altKey,ctrlKey:event.ctrlKey,
                metaKey:event.metaKey,shiftKey:event.shiftKey,isComposing:event.nativeEvent.isComposing});
              if(direction!==undefined){
                event.preventDefault();event.stopPropagation();
                if(event.repeat)return;
                const index=vectorCanvasRelativePath(visiblePaths.map(row=>row.index),selected,direction);
                const next=visiblePaths.find(row=>row.index===index);
                if(next&&next.index!==selected){
                  select({path:next.index,node:0,contour:0});setJoinChoice('');
                  setKeyboardPathNotice({index:next.index,name:next.path.name});
                }
                return;
              }
            }
            if(lassoTool){if(canvasEditable)lassoMove.keyDown(event);return;}
            if(measureTool){measure.keyDown(event);return;}
            if(shapeMode){shape.keyDown(event);return;}
            if(transformTool){directTransform.keyDown(event);return;}
            if(moveTool){directMove.keyDown(event);return;}
            if(activeCanvasTool==='edit'&&event.target===event.currentTarget&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&
              (event.key==='ArrowUp'||event.key==='ArrowDown'||event.key==='ArrowLeft'||event.key==='ArrowRight')){
              event.preventDefault();event.stopPropagation();
              if(event.repeat||newPath||!canvasEditable||relatedClip||busy||svgPending||gesture.current)return;
              const step=event.shiftKey?10:1;
              const x=event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0;
              const y=event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0;
              setGraphic(g=>{
                if(!g||g.paths[selected]?.pathId!==path?.pathId)return g;
                const edit=moveVectorLassoAnchors(g,selected,contour,[activeNode],{x,y});
                if(!('path'in edit)||!edit.changed)return g;
                return {...g,paths:g.paths.map((part,i)=>i===selected?edit.path:part)};
              });
              return;
            }
            if(activeCanvasTool==='pen')pen.keyDown(event);
          }} onKeyUp={event=>{if(lassoTool){if(canvasEditable)lassoMove.keyUp(event);}else if(transformTool)directTransform.keyUp(event);else if(shapeMode)shape.keyUp(event);else if(moveTool)directMove.keyUp(event);}} className="w-full max-h-[60vh] aspect-square bg-[#10141b] border border-white/15 rounded-lg touch-none"
          onPointerDown={event=>{if(lassoTool){if(canvasEditable)lasso.down(event);}else if(pencilTool)pencil.down(event);else if(measureTool)measure.down(event);else if(marqueeTool)marquee.down(event);else if(shapeMode)shape.down(event);else if(activeCanvasTool==='pen')pen.down(event);else if(activeCanvasTool==='edit')canvasPick.down(event);}} onPointerLeave={()=>{if(measureTool)measure.leave();}}
          onPointerMove={event=>{if(viewport.move(event)||directTransform.move(event)||directMove.move(event)||lassoMove.move(event)||busy)return;if(lassoTool){if(canvasEditable)lasso.move(event);return;}if(pencilTool){pencil.move(event);return;}if(measureTool){measure.move(event);return;}if(marqueeTool){marquee.move(event);return;}if(shapeMode){shape.move(event);return;}if(activeCanvasTool==='pen'){pen.move(event);return;}canvasPick.move(event);sampleMarkerDrag(event);}}
          onPointerUp={event=>{if(viewport.end(event)||directTransform.up(event)||directMove.up(event)||marquee.up(event)||pencil.up(event)||lassoMove.up(event)||lasso.up(event))return;if(drag.current&&drag.current.pointerId!==event.pointerId)return;if(!drag.current)canvasPick.up(event);sampleMarkerDrag(event);drag.current=null;finishGesture('drag',true);setSnapGuides([]);if(shapeMode)shape.up(event);else if(activeCanvasTool==='pen')pen.up(event);}} onPointerCancel={event=>{if(viewport.end(event)||directTransform.cancelPointer(event)||directMove.cancelPointer(event)||marquee.cancelPointer(event)||pencil.cancelPointer(event)||lassoMove.cancelPointer(event)||lasso.cancelPointer(event))return;canvasPick.cancel(event);if(drag.current&&drag.current.pointerId!==event.pointerId)return;drag.current=null;finishGesture('drag',false);setSnapGuides([]);if(shapeMode)shape.cancelPointer(event);else if(activeCanvasTool==='pen')pen.cancelPointer(event);}} onLostPointerCapture={event=>{if(viewport.end(event)||directTransform.cancelPointer(event)||directMove.cancelPointer(event)||marquee.cancelPointer(event)||pencil.cancelPointer(event)||lassoMove.cancelPointer(event)||lasso.cancelPointer(event))return;canvasPick.cancel(event);if(drag.current&&drag.current.pointerId!==event.pointerId)return;drag.current=null;finishGesture('drag',false);setSnapGuides([]);if(shapeMode)shape.cancelPointer(event);else if(activeCanvasTool==='pen')pen.cancelPointer(event);}}>

          <defs>{visiblePaths.map(({path:p,index:i})=>p.gradient&&p.closed?<VectorGradientPaint key={`gradient-${i}`} id={`forge-g${i}`} gradient={p.gradient}/>:null)}
            {visiblePaths.map(({path:staticPath,index:i})=>{
              const p=canvasPaintPath(staticPath,i);
              const id=`forge-effect-${i}`,effect=vectorPathEffect(p,id);
              return effect?.kind==='inner-lighting'?<VectorInnerLightingFilter key={`inner-lighting-${i}`} id={id} innerShadow={p.innerShadow}
                shadow={p.shadow} glow={p.glow} region={effect.region}/>:
                effect?.kind==='lighting'?<VectorLightingFilter key={`lighting-${i}`} id={id} shadow={p.shadow} glow={p.glow} region={effect.region}/>:
                effect?.kind==='shadow'?<VectorShadowFilter key={`shadow-${i}`} id={id} shadow={p.shadow} region={effect.region}/>:
                effect?.kind==='glow'?<VectorGlowFilter key={`glow-${i}`} id={id} glow={p.glow} region={effect.region}/>:null;
            })}
            {clipPlan?.definitions.map(c=><clipPath key={c.id} id={c.id} clipPathUnits="userSpaceOnUse"><path d={c.d} clipRule={c.rule}/></clipPath>)}
          </defs>
          <g {...(canvasRows.some(({path:p})=>p.appearance?.blendMode!==undefined)?VECTOR_BLEND_ISOLATION_PROPS:{})}>
            {backdropFill&&<rect data-vector-canvas-backdrop fill={backdropFill}
              x={viewport.view.x} y={viewport.view.y} width={viewport.view.size} height={viewport.view.size}
              pointerEvents="none" aria-hidden="true"/>}
            {canvasRows.map(({path:staticPath,index:i})=>{
              const p=canvasPaintPath(staticPath,i);
              const effect=vectorPathEffect(p,`forge-effect-${i}`);
              const target=moveTool&&!viewport.hand&&!newPath&&(groupMoveTool?groupIds.includes(i):i===selected&&canvasEditable);
              const pick=canvasPickEnabled&&(p.appearance?.opacity??1)>0&&visibleVectorPaint(p);
              const maskHit=target&&!groupMoveTool&&clipSource&&!visibleVectorPaint(p);
              const fillRule=maskHit?(p.fillRule??graphic?.clips?.find(c=>c.source===i)?.rule):p.fillRule;
              const paint=p.paintStack&&!maskHit?<g clipPath={clipPlan?.references[i]}><VectorPaintLayers stack={p.paintStack} closed={p.closed} fillRule={p.fillRule} origin={p.nodes[0]}
                id={`forge-g${i}-stack`} d={pathData(p)} canvasPick={pick} moveTarget={target?{name:p.name,down:event=>{directMove.down(event,svg.current,i);}}:undefined}/></g>:
                <path d={pathData(p)} fill={p.gradient&&p.closed?`url(#forge-g${i})`:p.fill} fillRule={fillRule} clipPath={clipPlan?.references[i]} {...vectorStrokeProps(p)} pointerEvents={target?(maskHit?'fill':'visiblePainted'):pick?'visiblePainted':'none'} data-vector-pick-paint={pick?true:undefined} className={target?'cursor-move':undefined} onPointerDown={target?event=>{directMove.down(event,svg.current,i);}:undefined} data-vector-selected-move-target={target?'true':undefined}/>;
              const visual=effect?<g filter={effect.filter}>{paint}</g>:paint;
              return <g key={i} data-vector-canvas-path={i} {...vectorPathAppearanceProps(p.appearance)}>{visual}</g>;
            })}
          </g>
          {soloIndex===undefined&&graphic?.texts?.map(t=><text key={t.id} x={t.x} y={t.y} fontFamily={VECTOR_TEXT_FONT_STACK} fontSize={t.fontSize} fontWeight={t.fontWeight} fill={t.fill}
            textAnchor={t.align==='left'?'start':t.align==='right'?'end':'middle'} letterSpacing={t.letterSpacing} xmlSpace="preserve"
            pointerEvents={busy||svgPending||newPath||activeCanvasTool!=='edit'?'none':'visiblePainted'} onPointerDown={event=>{event.stopPropagation();setSelectedTextId(t.id);}} data-vector-point-text={t.id}>
            {t.text.split(/\r\n|\r|\n/).map((line,i)=><tspan key={i} x={t.x} dy={i?t.fontSize*t.lineHeight:0}>{line}</tspan>)}
          </text>)}

          {graphic?.artboards?.map(board=>board.id===activeNamedArtboard?.id?null:<g key={board.id} aria-hidden="true" pointerEvents="none">
            <rect {...namedArtboardGuide(board).frame} fill="none" stroke="#a1a1aa" strokeWidth={1.5} strokeDasharray="8 8" vectorEffect="non-scaling-stroke"/>
            <text x={board.x+3} y={Math.max(18,board.y-5)} fontSize={15} fill="#cbd5e1">{board.name}</text>
          </g>)}
          {guide&&<g aria-hidden="true" pointerEvents="none" fill="none">
            <rect {...guide.frame} stroke="#ffffff" strokeWidth={2} strokeDasharray="12 8"/>
            <rect {...guide.safe} stroke="#65e1c5" strokeWidth={2} strokeDasharray="6 6"/>
            {activeNamedArtboard&&<text x={guide.frame.x+3} y={Math.max(18,guide.frame.y-5)} fontSize={15} fill="#ffffff">{activeNamedArtboard.name}</text>}
          </g>}
          {!newPath&&repeatGhosts.length>0&&<g aria-label="Repeat draft outline" pointerEvents="none">
            {repeatGhosts.map(g=><path key={`${g.row}:${g.column}`} d={pathData(g.path)} fill={g.path.closed?'#56d3f5':'none'} fillRule={g.path.fillRule} fillOpacity={.15} stroke="#56d3f5" strokeWidth={2} strokeDasharray="5 5" vectorEffect="non-scaling-stroke"/>)}
          </g>}
          <VectorSnapGuides guides={snapGuides}/>
          {lassoTool&&canvasEditable&&lasso.preview&&<VectorAnchorLassoOverlay {...lasso.preview}/>}
          {lassoTool&&canvasEditable&&(lassoMove.preview?vectorContours(lassoMove.preview)[contour]??[]:editNodes).map((node,i)=>{
            const marked=lassoIds.includes(i);
            return <circle key={i} data-vector-lasso-anchor={i} data-selected={marked?'true':undefined}
              cx={node.x} cy={node.y} r={Math.max(2,4*transformUnitsPerPixel)} fill={marked?'#9fe8ff':'#293647'}
              stroke="#9fe8ff" strokeWidth={1.5} vectorEffect="non-scaling-stroke"
              pointerEvents={marked&&!relatedClip?'auto':'none'} className={marked&&!relatedClip?'cursor-move':undefined}
              onPointerDown={marked?event=>{lassoMove.down(event,svg.current,i);}:undefined}/>;
          })}
          {pencil.preview&&<path data-vector-pencil-draft d={pathData(pencil.preview)} fill="none" {...vectorStrokeProps(pencil.preview)} opacity={.65} pointerEvents="none"/>}
          {groupMoveTool&&groupIds.map(i=>{
            const original=graphic?.paths[i];
            if(!original)return null;
            const p=canvasPaintPath(original,i);
            return <path key={i} data-vector-group-move-outline={i} aria-hidden="true" pointerEvents="none"
              d={pathData(p)} clipPath={clipPlan?.references[i]} fill="none" stroke="#9fe8ff" strokeWidth={2}
              strokeDasharray="3 4" vectorEffect="non-scaling-stroke"/>;
          })}
          {measureTool&&<VectorMeasureOverlay from={measure.from} to={measure.measurement?.to} keyboard={measure.keyboard}
            preview={measure.preview} unitsPerPixel={transformUnitsPerPixel}/>}
          {marqueeTool&&<g aria-hidden="true" pointerEvents="none">
            {selectedMarquee.map(i=>{
              const path=graphic?.paths[i], bounds=marqueePaths.find(candidate=>candidate.id===i)?.bounds;
              if(!path)return null;
              const outline={fill:'none',stroke:'#9fe8ff',strokeWidth:2.5,strokeDasharray:'3 3',vectorEffect:'non-scaling-stroke'};
              return clipPlan?.references[i]&&bounds
                ?<rect key={i} data-vector-marquee-selected={i} {...outline} x={bounds.left} y={bounds.top} width={bounds.right-bounds.left} height={bounds.bottom-bounds.top}/>
                :<path key={i} data-vector-marquee-selected={i} {...outline} d={pathData(path)}/>;
            })}
            {marquee.preview&&<VectorMarqueeOverlay region={marquee.preview.region} mode={marquee.preview.mode}/>}
          </g>}
          {transformTool&&directTransform.bounds&&<VectorDirectTransformHandles bounds={directTransform.bounds}
            unitsPerPixel={transformUnitsPerPixel} onStart={(event,mode)=>{directTransform.down(event,svg.current,mode);}}/>}
          {shape.preview&&<path data-vector-shape-draft d={pathData(shape.preview)} fill={shape.preview.fill} {...vectorStrokeProps(shape.preview)} opacity={.6} pointerEvents="none"/>}
          {shape.crosshair&&<circle cx={shape.crosshair.x} cy={shape.crosshair.y} r={5} stroke="#ffffff" fill="none" pointerEvents="none"/>}
          {canvasEditable&&activeCanvasTool==='edit'&&markers.map(m=>m.kind==='node'?null:<line key={m.kind} x1={editNodes[m.node].x} y1={editNodes[m.node].y} x2={m.x} y2={m.y} stroke="#fff" strokeWidth={2} pointerEvents="none"/>)}
          {canvasEditable&&(activeCanvasTool==='edit'||activeCanvasTool==='pen')&&markers.map(m=><circle key={m.node+m.kind} cx={m.x} cy={m.y} r={m.kind==='node'?13:10} fill={m.kind==='node'?'#66e0c2':'white'} stroke="#141820" strokeWidth={3}
            aria-label={`Point ${m.node+1} ${m.kind}`} onPointerDown={event=>{if(activeCanvasTool!=='edit'||busy||!canvasEditable||drag.current||!event.isPrimary||event.button!==0)return;event.stopPropagation();svg.current?.focus({preventScroll:true});beginGesture('drag');setActiveNode(m.node);drag.current={...m,pointerId:event.pointerId,screenX:event.clientX,screenY:event.clientY};svg.current?.setPointerCapture(event.pointerId);}}/>)}
          {canvasEditable&&activeCanvasTool==='edit'&&editNodes[activeNode]&&<circle
            aria-hidden="true" data-vector-active-anchor="true" pointerEvents="none"
            cx={editNodes[activeNode].x} cy={editNodes[activeNode].y} r={17}
            fill="none" stroke="#f9cd75" strokeWidth={2} vectorEffect="non-scaling-stroke"/>}
        </svg>
        {lassoTool?<div className="mt-2 space-y-1 text-xs text-white/65" aria-label="Anchor lasso">
          {!canvasEditable?<p role="status">Unlock and show this path in the outline before selecting or moving anchors.</p>:<>
            <p>Draw around anchors on the active contour. Shift adds; Alt subtracts. Escape cancels the gesture.</p>
            <output aria-live="polite">{lassoIds.length} {lassoIds.length===1?'anchor':'anchors'} selected</output>
            {relatedClip?<p role="status">{VECTOR_LINKED_ANCHOR_MOVE_MESSAGE}</p>:<p>Drag a selected anchor to move the group. Hold Shift during the drag to lock its axis.</p>}
          </>}
        </div>:measureTool?<VectorMeasureReadout measurement={measure.measurement} preview={measure.preview} onReset={measure.clear}/>:
         marqueeTool?<div className="mt-2 space-y-2 text-xs text-white/65" aria-label="Marquee selection">
          <p>Drag right to contain paths, left to intersect. Hold Shift to add. Selection uses path and mask bounds, not visible pixels; masked holes can still count.</p>
          <output aria-live="polite">{selectedMarquee.length} {selectedMarquee.length===1?'path':'paths'} selected</output>
          {selectedMarquee.length>0&&<div className="flex flex-wrap gap-2">
            {selectedMarquee.map(i=><button key={i} className={button} type="button" onClick={()=>{
              setSelected(i);setActiveContour(0);setActiveNode(0);setJoinChoice('');setCanvasTool('edit');
            }}>Edit {graphic?.paths[i].name}</button>)}
            {groupPlan&&groupPlan.ids.length>=2&&<button className={button} type="button" onClick={startGroupMove} disabled={groupBlocked}>
              Move {groupPlan.ids.length} {groupPlan.added.length?'paths as linked group':'selected paths'}
            </button>}
            <button className={button} type="button" onClick={()=>setMarqueeSelection(null)}>Clear path selection</button>
          </div>}
          {groupPlan&&groupPlan.added.length>0&&<p>Includes these linked masks or targets: {groupPlan.added.map(i=>graphic?.paths[i].name).join(', ')}.</p>}
        </div>:<p className="mt-2 text-xs text-white/65">{activeCanvasTool==='hand'?'Drag to pan; no artwork is edited.':activeCanvasTool==='pen'?'Click for a corner, or drag to draw a curve.':pencilTool?'Drag to draw a freehand stroke. Release to add editable anchors; Escape cancels.':shapeMode?'Drag to draw. Shift locks proportions; Alt draws from center. Keyboard: arrows move, Enter sets points, Escape cancels.':transformTool?'Drag a corner to scale or the top handle to rotate. Shift locks scale proportions or snaps rotation to 15°. Escape cancels.':groupMoveTool?(groupIds.length?`Drag selected artwork to move ${groupIds.length} paths together. Shift locks the axis; Escape cancels.`:'The drawing changed. Select paths again to move a group.'):moveTool?'Drag the selected path to move it. Shift locks the axis; Escape cancels.':('Click or tap artwork to select; repeat in the same spot to cycle overlaps.'+(canvasEditable&&!relatedClip?' Drag anchors or curve handles, or use arrow keys to move the selected anchor by 1 unit; hold Shift for 10.':''))}</p>}
        {transformTool&&directTransform.error&&<p role="status" className="mt-1 text-xs text-red-300">{directTransform.error}</p>}
      </div>
      <div className="space-y-3">
        <form className="space-y-2" onSubmit={e=>void generate(e)}>
          <label className="block text-sm">Generation engine<select className={field} value={generationEngine} disabled={busy} onChange={e=>setGenerationEngine(e.target.value as 'offline'|'local-model')}>
            <option value="offline">Offline procedural planner (no model)</option>
            <option value="local-model">Optional installed local model</option>
          </select></label>
          <p className="text-xs text-white/65">{generationEngine==='offline'?'Offline procedural planner (the default; no model or network) draws layered, editable illustrated families (105 families, named-part colors, compact/large camera lenses, 3/5/7/9 plant leaves, clock times showing HH:MM:SS) with accent colors, two-object spatial instructions and up to four supported grouped objects within the current path limit. Unsupported prompts are rejected without replacing the drawing.':'Optional local model generation requires an installed Ollama model and is never required. Nothing is sent to a cloud API.'}</p>
          <label className="block text-sm">Describe the graphic<textarea value={prompt} maxLength={3000} required onChange={e=>setPrompt(e.target.value)} className={field} rows={3} placeholder={generationEngine==='offline'?'A teal camera with gold lens':'A tall blue tank with a domed top, a narrow base, and two copper outlets'}/></label>
          {generationEngine==='local-model'&&<>
          <label className="block text-sm">Installed local Ollama model<input value={model} maxLength={120} required onChange={e=>setModel(e.target.value)} className={field} placeholder="Enter the model name"/></label>
          <VectorForgeBriefControls value={designBrief} onChange={setDesignBrief} disabled={busy} referenceColors={vectorGenerationReferenceColors(graphic)}/>
          <label className="block text-sm">Drawing treatment<select className={field} value={treatment} disabled={busy} onChange={e=>setTreatment(e.target.value as VectorTreatment)}>
            {Object.entries(VECTOR_TREATMENTS).map(([key,style])=><option key={key} value={key}>{style.label}</option>)}
          </select></label>
          <label className="block text-sm"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)} disabled={busy}/> Compare two styles</label></>}
          <button className={button} disabled={busy||svgPending} type="submit">{busy?'Drawing…':generationEngine==='local-model'&&compare?'Draw two alternatives':'Generate vector'}</button>
          {busy&&<button className={button} type="button" onClick={()=>cancelGeneration()}>Cancel drawing</button>}
          <p aria-live="polite" aria-atomic="true" className="text-xs text-white/75">{draftStep}</p>
          {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
        </form>
        {variants.length>0&&<section aria-label="Drawing alternatives" className="space-y-2">
          <p className="text-sm">Your current drawing stays unchanged until you use an alternative.</p>
          <VectorComparisonViewport disabled={!variants.some(slot=>slot.kind==='ready')}>
<div className="grid grid-cols-2 gap-2">{variants.map(slot=>{
            const label=VECTOR_TREATMENTS[slot.treatment].label;
            return <div key={slot.treatment} className="space-y-2 rounded-md border border-white/15 p-2">
              {slot.kind==='ready'?<>
                <VectorComparisonPreview graphic={slot.artwork} label={label}/>
                <VectorCandidateStructure graphic={slot.artwork} label={label}/>
                <button className={button} type="button" onClick={()=>{cancelGeneration();openCopy(slot.artwork);}}>Use {label}
              </button></>:<>
                <p className="text-sm">{label}</p>
                <p className="text-xs text-white/65" role="status">{slot.kind==='queued'?'Waiting…':slot.kind==='running'?'Drawing…':
                  slot.kind==='duplicate'?'This matched the other drawing.':slot.kind==='cancelled'?'Stopped.':'Could not finish this drawing.'}</p>
                {retryableVectorVariant(slot.kind)&&<button className={button} type="button" disabled={busy||svgPending}
                  onClick={()=>retryVariant(slot.treatment)}>Retry {label}</button>}
              </>}
            </div>;
          })}</div>
          </VectorComparisonViewport>
          <button className={button} type="button" onClick={()=>{cancelGeneration();clearComparison();}}>Keep current drawing</button>
        </section>}
        <fieldset disabled={busy||svgPending} className="space-y-2 border-t border-white/15 pt-3">
          {newPath?<div className="flex flex-wrap gap-2"><button className={button} disabled={!path||path.nodes.length<2} onClick={pen.finish}>Finish path</button><button className={button} disabled={!path?.nodes.length&&!pen.preview} onClick={pen.undo}>Undo point</button><button className={button} onClick={pen.cancel}>Cancel path</button></div>:<button className={button} disabled={(graphic?.paths.length??0)>=MAX_VECTOR_PATHS} onClick={startPath}>Draw new path</button>}
          {!newPath&&path&&<div className="flex flex-wrap gap-2">
            <button className={button} type="button" aria-pressed={transformTool} disabled={!directTransform.bounds}
              onClick={()=>chooseCanvasTool('transform')}>Rotate or scale on canvas</button>
            <button className={button} type="button" aria-pressed={activeCanvasTool==='move'} disabled={!canvasEditable} onClick={()=>chooseCanvasTool('move')}>Move selected path on canvas</button>
          </div>}
          {!newPath&&<div className="flex flex-wrap gap-2">
            <button type="button" className={button} aria-pressed={shapeMode==='rectangle'} disabled={(graphic?.paths.length??0)>=MAX_VECTOR_PATHS} onClick={()=>chooseCanvasTool('rectangle')}>Draw rectangle on canvas</button>
            <button type="button" className={button} aria-pressed={shapeMode==='ellipse'} disabled={(graphic?.paths.length??0)>=MAX_VECTOR_PATHS} onClick={()=>chooseCanvasTool('ellipse')}>Draw ellipse on canvas</button>
          </div>}
          {!newPath&&path&&<button type="button" className={button} aria-pressed={lassoTool} disabled={!canvasEditable}
            onClick={()=>chooseCanvasTool('anchorLasso')}>Lasso anchors</button>}
          {!newPath&&<button type="button" className={button} aria-pressed={pencilTool} disabled={(graphic?.paths.length??0)>=MAX_VECTOR_PATHS}
            onClick={()=>chooseCanvasTool('pencil')}>Draw freehand with Pencil</button>}
          {!newPath&&<VectorPrimitivePanel disabled={busy||svgPending||(graphic?.paths.length??0)>=MAX_VECTOR_PATHS} onAdd={added=>{
            setGraphic(g=>g?{...g,paths:[...g.paths,added]}:{title:'New vector graphic',paths:[added]});
            setSelected(graphic?.paths.length??0);setActiveNode(0);setJoinChoice('');
          }}/>}
          {graphic&&path&&<>
            <label className="block text-sm">Path<select className={field} value={selected} disabled={newPath} onChange={e=>{setSelected(+e.target.value);setActiveNode(0);setJoinChoice('');}}>{graphic.paths.map((p,i)=><option key={i} value={i}>{p.name}</option>)}</select></label>
            {!newPath&&<VectorPathOutlinePanel paths={graphic.paths} selected={selected}
              onSelect={index=>{directMove.cancel();directTransform.cancel();setSelected(index);setActiveNode(0);setJoinChoice('');}} onFlag={toggleOutline}/>}
            {path.locked&&!newPath&&<p role="status" className="text-xs text-white/65">This path is locked. Unlock it in the path outline to edit.</p>}
            {path.hidden&&!newPath&&<p className="text-xs text-white/65">Hidden from paint and export; mask links are retained.</p>}
            {!newPath&&<VectorGroupsPanel key={'groups-'+graphic.paths.length} graphic={graphic} onChange={setGraphic}/>}
            {!newPath&&<VectorLayoutPanel key={'layout-'+graphic.paths.length} graphic={graphic} activeIndex={selected} onChange={setGraphic}/>}
            {!newPath&&<VectorLiveCompoundPanel key={'live-compound-'+selected} graphic={graphic} index={selected}
              disabled={busy||svgPending||!!history.state.pending} onApply={(before,next,index)=>dispatch({type:'update',apply:old=>{
                if(old.graphic!==before)return old;
                const changed=prepareOutlineEdit(before,reconcileGroupedArtwork(before,next));
                return changed===before?old:{graphic:changed,selection:{path:index,node:0,contour:0}};
              }})}/>}
            <fieldset disabled={!pathEditable&&!newPath} className="min-w-0 space-y-2">
            {path.contours&&<div className="flex flex-wrap items-center gap-3 text-sm">
              <label>Contour <select aria-label="Vector contour" className={field} value={contour} onChange={e=>{setActiveContour(+e.target.value);setActiveNode(0);}}>
                {rings.map((_,i)=><option key={i} value={i}>{i===0?'First contour':'Contour '+(i+1)}</option>)}
              </select></label>
              <label>Fill rule <select aria-label="Vector fill rule" className={field} value={path.fillRule??'nonzero'} onChange={e=>editPath({fillRule:e.target.value==='evenodd'?'evenodd':'nonzero'})}>
                <option value="nonzero">Nonzero winding</option><option value="evenodd">Even–odd</option>
              </select></label>
            </div>}
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label><input type="checkbox" checked={path.closed} disabled={clipSource||Boolean(path.contours)||path.nodes.length<3} onChange={e=>editPath({closed:e.target.checked,fill:e.target.checked?'#1f766c':'none',gradient:undefined})}/> Close shape</label>
              {!path.paintStack&&<>
              <label>Fill <input aria-label="Fill color" type="color" disabled={!path.closed} value={path.fill==='none'?'#1f766c':path.fill} onChange={e=>editPath({fill:e.target.value})}/></label>
              <label>Stroke <input aria-label="Stroke color" type="color" value={path.stroke==='none'?'#66e0c2':path.stroke} onChange={e=>editPath({stroke:e.target.value,width:path.width||4})}/></label>
              <label>Width <input type="number" min={0} max={80} className="bg-black/25 w-16" value={path.width} onChange={e=>{beginGesture('width');editPath({width:Math.max(0,Math.min(80,+e.target.value))});}}
                onBlur={()=>finishGesture('width',true)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();finishGesture('width',true);}}}/></label>
              </>}
            </div>
            {path.closed&&!path.paintStack&&<div className="flex flex-wrap items-center gap-2 text-sm">
              <label><input type="checkbox" checked={Boolean(path.gradient)} onChange={e=>editPath({gradient:e.target.checked?{from:path.fill==='none'?'#1f766c':path.fill,to:'#0d263f',angle:90}:undefined})}/> Gradient</label>
              {path.gradient&&<VectorGradientControls gradient={path.gradient} onChange={gradient=>editPath({gradient})}/>}
            </div>}
            {!newPath&&<details className="text-sm border border-white/15 rounded-md p-2">
              <summary className="cursor-pointer">Multiple paints</summary>
              {path.paintStack?<VectorPaintStackControls key={selected} stack={path.paintStack} closed={path.closed} onChange={paintStack=>editPath({paintStack})}/>:
                <button className={button} type="button" onClick={()=>editPath(promoteVectorPaintStack(path))}>Enable multiple paints</button>}
            </details>}
            {!newPath&&<VectorPaletteHarmonyPanel graphic={graphic} onApply={setGraphic}/>}
            {!newPath&&<details className="text-sm border border-white/15 rounded-md p-2" onToggle={event=>setRecolorOpen(event.currentTarget.open)}>
              <summary className="cursor-pointer">Artwork recoloring</summary>
              {recolorOpen&&<VectorRecolorPanel graphic={graphic} renderPreview={vectorDataUrl} onApply={next=>setGraphic(next)}/>}

            </details>}
            {!newPath&&<details className="text-sm border border-white/15 rounded-md p-2">
              <summary className="cursor-pointer">Corners</summary>
              <VectorCornerRadiusControls path={path} onChange={cornerRadius=>editPath({cornerRadius})}/>
            </details>}
            {!newPath&&<VectorAppearanceCopyPanel graphic={graphic} index={selected} disabled={busy||svgPending} onApply={setGraphic}/>}
            {!newPath&&<details className="text-sm border border-white/15 rounded-md p-2">
              <summary className="cursor-pointer">Path appearance and lighting</summary>
              <VectorPathAppearanceControls appearance={path.appearance}
                onChange={appearance=>{if(!opacityCanceled.current)editPath({appearance});}}
                onOpacityStart={()=>{opacityCanceled.current=false;beginGesture('opacity');}}
                onOpacityEnd={commit=>{opacityCanceled.current=false;finishGesture('opacity',commit);}}/>
              {clippedTarget?<p className="mt-2 text-xs text-white/65" role="status">Drop shadow, inner shadow and glow are unavailable on clipped artwork. They remain available on other paths.</p>:<>
                <VectorShadowControls shadow={path.shadow} onChange={shadow=>editPath({shadow})}/>
                <VectorGlowControls glow={path.glow} onChange={glow=>editPath({glow})}/>
                <VectorInnerShadowControls innerShadow={path.innerShadow} onChange={innerShadow=>editPath({innerShadow})}/>
              </>}
            </details>}
            {!newPath&&editNodes[activeNode]&&<button className={button} type="button" onClick={()=>{
              const n=editNodes[activeNode];editContour(editNodes.map((other,i)=>i===activeNode?{...n,in:n.in??[n.x-55,n.y],out:n.out??[n.x+55,n.y]}:other));
            }}>Add curve handles</button>}
            {!newPath&&<>
              <label className="block text-sm">Anchor point <select className={field} value={activeNode} onChange={e=>setActiveNode(+e.target.value)}>
                {editNodes.map((node,i)=><option key={i} value={i}>Point {i+1} — X {anchorCoordinate(node.x)}, Y {anchorCoordinate(node.y)}</option>)}
              </select></label>
              {activeCanvasTool==='edit'&&canvasEditable&&!relatedClip&&editNodes[activeNode]&&
                <button className={button} type="button" disabled={busy||svgPending}
                  onClick={()=>svg.current?.focus()}>Focus canvas for anchor editing</button>}
              {editNodes[activeNode]&&<details className="text-sm border border-white/15 rounded-md p-2">
                <summary className="cursor-pointer">Precise anchor coordinates</summary>
                <VectorPointInspector path={path} contour={contour} index={activeNode} onCommit={(before,after)=>{
                  setGraphic(g=>g&&g.paths[selected]===before?{...g,paths:g.paths.map((p,i)=>i===selected?after:p)}:g);

                }}/>
              </details>}
              <div className="flex flex-wrap gap-2">
                <button className={button+' aria-disabled:opacity-40'} type="button" aria-disabled={Boolean(insertReason)}
                  aria-describedby={insertReason?anchorStatusId+'-insert':anchorStatusId} onClick={()=>changeAnchor(true)}>Insert anchor</button>
                <button className={button+' aria-disabled:opacity-40'} type="button" aria-disabled={Boolean(deleteReason)}
                  aria-describedby={deleteReason?anchorStatusId+'-delete':anchorStatusId} onClick={()=>changeAnchor(false)}>Delete anchor</button>
                <button className={button} type="button" disabled={!vectorPathEditable(graphic.paths[selected+1])} onClick={()=>commitGraphicAt(moveVectorPath(graphic,selected,1),selected+1)}>Bring forward</button>
                <button className={button} type="button" disabled={!vectorPathEditable(graphic.paths[selected-1])} onClick={()=>commitGraphicAt(moveVectorPath(graphic,selected,-1),selected-1)}>Send backward</button>
              </div>
              {!insertReason&&!path.cornerRadius&&<details className="text-sm border border-white/15 rounded-md p-2">
                <summary className="cursor-pointer">Insert anchor by distance</summary>
                <p className="mt-2 text-xs text-white/65">Distance follows the segment from the selected anchor to the next one. The path stays in one piece.</p>
                <label className="mt-2 block">Segment distance (%)
                  <input className={field} type="number" min={0.1} max={99.9} step="any" value={insertPercent}
                    onChange={e=>setInsertPercent(e.target.value)}/>
                </label>
                <button className={button+' mt-2'} type="button" onClick={()=>changeAnchor(true,true)}>Insert at distance</button>
              </details>}
              {insertReason&&<p id={anchorStatusId+'-insert'} className="text-xs text-white/65">{insertReason}</p>}
              {deleteReason&&deleteReason!==insertReason&&<p id={anchorStatusId+'-delete'} className="text-xs text-white/65">{deleteReason}</p>}
              {deleteReason&&deleteReason===insertReason&&<span id={anchorStatusId+'-delete'} className="sr-only">{deleteReason}</span>}
              <p id={anchorStatusId} role="status" aria-atomic="true" className="text-xs text-white/70">{anchorEditNotice?.graphic===graphic?anchorEditNotice?.message:''}</p>
            </>}
            {!newPath&&<details className="text-sm border border-white/15 rounded-md p-2"><summary className="cursor-pointer">Path joins and handles</summary>
              <label className="block mt-2">Handle mode<select className={field} value={handleMode} onChange={e=>setHandleMode(e.target.value as VectorHandleMode)}>
                <option value="corner">Independent</option><option value="smooth">Smooth</option><option value="symmetric">Symmetric</option>
              </select></label>
              {editNodes[activeNode]&&<VectorAnchorConvertPanel key={selected+':'+contour+':'+activeNode}
                graphic={graphic} index={selected} contour={contour} node={activeNode}
                disabled={!canvasEditable||relatedClip||busy||svgPending}
                onApply={(before,after)=>{
                  if(!canvasEditable||relatedClip||busy||svgPending||gesture.current)return;
                  setGraphic(g=>g===graphic&&g.paths[selected]===before
                    ?{...g,paths:g.paths.map((p,i)=>i===selected?after:p)}:g);
                }}/>}
              <button className={button} type="button" disabled={!canvasEditable||Boolean(history.state.pending)}
                title="Reverse curve traversal without moving its anchors. Stroke dash direction may change."
                onClick={()=>pathAction(()=>{
                  if(!canvasEditable||gesture.current||history.state.pending)return;
                  const next=prepareArtworkEdit(graphic,{...graphic,paths:graphic.paths.map((part,i)=>i===selected?reverseVectorPath(part):part)});
                  if(!next||next===graphic)return;
                  dispatch({type:'update',apply:old=>old.graphic===graphic?{graphic:next,
                    selection:{...old.selection,node:reversedVectorAnchor(activeNode,editNodes.length,anchorClosed)}}:old});
                })}>Reverse path direction</button>
              <button className={button} type="button" disabled={clipSource||Boolean(path.contours)} onClick={()=>pathAction(()=>{
                editPath(path.closed?openVectorPathAt(path,activeNode):closeVectorPathAt(path,'start'));setActiveNode(0);
              })}>{path.closed?'Open at selected anchor':'Join ends to close'}</button>
              {!relatedClip&&!path.closed&&graphic.paths.some((p,i)=>i!==selected&&!p.closed&&vectorPathEditable(p)&&!isVectorClipLinked(graphic,i))&&<>
                <label className="block mt-2">Join this end to<select className={field} value={joinChoice} onChange={e=>setJoinChoice(e.target.value)}>
                  <option value="">Choose another path</option>{graphic.paths.flatMap((p,i)=>i===selected||p.closed||isVectorClipLinked(graphic,i)?[]:[
                    <option key={i+'s'} value={i+':start'}>{p.name} · start</option>,
                    <option key={i+'e'} value={i+':end'}>{p.name} · end</option>,
                  ])}
                </select></label>
                <button className={button} type="button" disabled={!joinChoice} onClick={()=>pathAction(()=>{
                  const [raw,end]=joinChoice.split(':');const j=Number(raw);
                  const other=graphic.paths[j];if(!other||j===selected||isVectorClipLinked(graphic,j))throw new Error('Choose another open path without a clip.');
                  const joined=joinVectorPaths(path,activeNode===0?'start':'end',other,end==='end'?'end':'start');
                  setGraphic(replaceVectorPathsPreservingClips(graphic,graphic.paths.flatMap((part,i)=>i===j?[]:[i===selected?joined:part])));
                  setSelected(selected-Number(j<selected));setActiveNode(0);setJoinChoice('');
                })}>Join paths</button>
              </>}
            </details>}
            {!newPath&&<VectorClipLinkPanel key={'clip-'+selected} graphic={graphic} target={selected}
              disabled={!pathEditable||busy||svgPending||Boolean(history.state.pending)||directMove.preview.length>0||Boolean(directTransform.preview||shape.preview)}
              onChange={(before,after)=>{dispatch({type:'update',apply:old=>old.graphic===before?{...old,graphic:after}:old});setAssetError('');}}/>}
            {!newPath&&<VectorStrokeOutlinePanel key={'stroke-outline-'+selected} graphic={graphic} index={selected}
              disabled={busy||svgPending||Boolean(history.state.pending)} onApply={(before,after)=>dispatch({type:'update',apply:old=>{
                if(old.graphic!==before)return old;
                const next=prepareArtworkEdit(old.graphic,after);
                return next===old.graphic?old:{graphic:next,selection:{...old.selection,node:0,contour:0}};
              }})}/>}
            {!newPath&&!path.paintStack&&<VectorStrokeControls key={'stroke-'+selected} style={path.strokeStyle} width={path.width} onChange={strokeStyle=>editPath({strokeStyle})}/>}
            {!newPath&&!busy&&!svgPending&&<VectorArtboardArrangementPanel key={'arrange-'+selected+'-'+graphic.paths.length} graphic={graphic} activeIndex={selected} safeFrame={guide?.safe} onChange={setGraphic} onGhosts={setRepeatGhosts}/>}
            {!newPath&&!relatedClip&&path.closed&&!path.contours&&path.nodes.every(n=>!n.in&&!n.out)&&<details className="text-sm border border-white/15 rounded-md p-2">
              <summary className="cursor-pointer">Offset flat outline</summary>
              <label className="block mt-2">Outline offset <input type="number" className={field} value={offsetDistance} onChange={e=>setOffsetDistance(e.target.value)}/></label>
              <p className="text-xs text-white/65 my-2">Positive expands; negative insets. The original is kept.</p>
              <button type="button" className={button} disabled={!offsetDistance.trim()||graphic.paths.length>=MAX_VECTOR_PATHS} onClick={()=>pathAction(()=>{
                const nodes=offsetVectorPolygon(path.nodes,Number(offsetDistance),{join:'miter',miterLimit:4});
                const next={...path,name:(path.name+' · offset').slice(0,100),nodes};
                validateVectorGraphic({...graphic,paths:[...graphic.paths,next]});
                setGraphic({...graphic,paths:[...graphic.paths,next]});setSelected(graphic.paths.length);setActiveNode(0);
              })}>Create offset copy</button>
            </details>}
            {!newPath&&<VectorTransformPanel key={'transform-'+selected} graphic={graphic} pathIndex={selected} disabled={busy||svgPending||!!history.state.pending} onChange={setGraphic}/>}
            {!newPath&&<VectorPathArcPanel key={'arc-'+selected} graphic={graphic} index={selected} onApply={(next,index)=>{setGraphic(next);setSelected(index);setActiveContour(0);setActiveNode(0);setJoinChoice('');}}/>}
            {!newPath&&<VectorBooleanPanel key={'boolean-'+selected} graphic={graphic} index={selected} onChange={(next,index)=>{setGraphic(next);setSelected(index);setActiveNode(0);}}/>}
            {!newPath&&relatedClip&&<p className="text-xs text-white/65">Mirror and radial copies are unavailable for linked artwork. Copy the path and mask together to preserve their link.</p>}
            {!newPath&&!relatedClip&&<VectorSymmetryPanel key={'symmetry-'+selected} graphic={graphic} index={selected} onApply={(next,index)=>{commitGraphicAt(replaceVectorPathsPreservingClips(graphic,next.paths),index);setJoinChoice('');}}/>}
            {!newPath&&<VectorPathRepairPanel key={'repair-'+selected} graphic={graphic} index={selected} onApply={(next,index)=>{commitGraphicAt(next,index);setJoinChoice('');}}/>}
            {!newPath&&<VectorStraightRepairPanel key={'straight-repair-'+selected} graphic={graphic} index={selected} anchor={activeNode} disabled={!!history.state.pending} onApply={(proposed,node)=>dispatch({type:'update',apply:old=>{
              if(old.graphic!==graphic||(old.selection.path??0)!==selected)return old;
              const next=prepareArtworkEdit(old.graphic,proposed);
              return !next||next===old.graphic?old:{graphic:next,selection:{path:selected,node,contour:0}};
            }})}/>}
            {!newPath&&<VectorKnifePanel key={'knife-'+selected} graphic={graphic} index={selected} disabled={!!history.state.pending} onApply={(next,index)=>{commitGraphicAt(next,index);setJoinChoice('');}}/>}
            {!newPath&&(graphic.paths.length>1||!!graphic.texts?.length)&&<button className={button} type="button" onClick={()=>{commitGraphicAt(remapVectorClips(graphic,graphic.paths.flatMap((_,i)=>i===selected?[]:[i])),0);}}>Remove path</button>}
            </fieldset>
          </>}
        </fieldset>
        <div className="space-y-2 border-t border-white/15 pt-3">
          <label className="block text-sm">Open editable SVG<input aria-label="Open editable SVG" aria-describedby="forge-svg-curve-help" type="file" accept=".svg,image/svg+xml" disabled={busy||svgPending} className={field}
            onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void openSvg(file);}}/></label>
          <p id="forge-svg-curve-help" className="text-xs text-white/65">SVG arcs and rounded rectangles become editable cubic approximations. Artboard, shapes and local symbol positions support absolute SVG units (px, mm, cm, in, Q, pt, pc).</p>
          <VectorForgePngTracePanel onOpen={openCopy} disabled={busy||svgPending||newPath}/>
          <VectorForgeRecoveryPanel recovery={recovery} onRestore={openCopy} disabled={busy||svgPending||newPath}/>
          <VectorGraphicLibraryPanel graphic={graphic} onOpen={openCopy} disabled={busy||svgPending||newPath||!!history.state.pending}
            onPlace={(next,index)=>{commitGraphicAt(next,index);clearComparison();setJoinChoice('');setAssetError('');}}/>
          <VectorForgePathClipboardPanel graphic={graphic} selectedIndex={selected} disabled={busy||svgPending||newPath} onAppend={(next,first)=>{commitGraphicAt(next,first);clearComparison();setJoinChoice('');setAssetError('');}}/>
          <VectorForgePresetsPanel graphic={graphic} path={path} onChangePath={editPath} onGuide={next=>{setNamedArtboardId(null);setArtboard(next);}} disabled={busy||svgPending||newPath}/>
          {graphic&&<VectorNamedArtboardsPanel graphic={graphic} activeId={activeNamedArtboard?.id} guideFrame={guide?.frame}
            disabled={busy||svgPending||newPath||Boolean(history.state.pending)} onSelect={setNamedArtboardId}
            onApply={(before,after)=>dispatch({type:'update',apply:old=>old.graphic===before?{...old,graphic:after}:old})}/>}
          {assetError&&<p className="text-sm text-red-300" role="alert">{assetError}</p>}
        </div>
        {path&&!newPath&&<form className="space-y-2 border-t border-white/15 pt-3" onSubmit={e=>void generate(e,true)}>
          <label className="block text-sm">Change only {path.name}<textarea className={field} rows={2} maxLength={3000} required value={revisePrompt} disabled={busy} onChange={e=>setRevisePrompt(e.target.value)} placeholder="Make this part wider and leave the other parts alone"/></label>
          <label className="block text-sm">Revision scope<select className={field} value={revisionMode} disabled={busy}
            onChange={event=>setRevisionMode(event.target.value==='redraw'?'redraw':'shape')}>
            <option value="shape">Shape only (keep appearance)</option>
            <option value="redraw">Shape and appearance</option>
          </select></label>
          <button type="submit" className={button} disabled={busy||!pathEditable||relatedClip||Boolean(path.contours)||!model.trim()||!revisePrompt.trim()}>Revise selected path</button>
        </form>}
        <VectorForgeDocumentPanel graphic={graphic} onOpen={openCopy} disabled={busy||svgPending||newPath}/>
        <VectorTextToolPanel texts={graphic?.texts??[]} selected={selectedTextId} onSelect={setSelectedTextId}
          onChange={texts=>setGraphic(g=>!texts.length&&!g?.paths.length?undefined:{...(g??{title:'New vector graphic',paths:[]}),texts:texts.length?texts:undefined})}
          disabled={busy||svgPending||newPath||!!history.state.pending}/>
        <VectorForgeSvgExportPanel selectedPathIndex={selected} graphic={graphic} artboard={guide?.frame} namedArtboardId={activeNamedArtboard?.id} disabled={busy||svgPending||newPath}/>
        {ready&&graphic&&!newPath&&<a className={button+' inline-block mr-2'} href={vectorDataUrl(graphic)} download="kinocraft-vector.svg">Download SVG</a>}
        <button type="button" disabled={!ready||busy||newPath||svgPending} className={button+' bg-[#075e52]'} onClick={()=>{if(graphic){onApply(graphic,replacing);recovery.applied();}}}>{replacing?'Update vector layer':'Add vector to scene'}</button>
      </div>
    </div>
  </dialog>;
}

