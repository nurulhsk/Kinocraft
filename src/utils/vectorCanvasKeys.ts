export type VectorCanvasHelpTool='edit'|'hand'|'pen'|'pencil'|'move'|'groupMove'|'transform'|'measure'|'marquee'|'anchorLasso'|'rectangle'|'ellipse';
type KeyRow=readonly [key:string,action:string];
const shapes={
 name:'Shape drawing',
 rows:[
  ['Arrow keys','Move the drawing point by 10 artboard units.'],
  ['Ctrl or ⌘ + Arrow keys','Move the point by 1 artboard unit.'],
  ['Enter','Start the shape, then press again to finish.'],
  ['Shift','Constrain proportions while sizing.'],
  ['Alt / Option','Draw from the center while sizing.'],
  ['Esc','Cancel the shape or leave the tool.'],
 ] as const,
};
const move={
 name:'Move paths',
 rows:[['Shift + drag','Keep movement on one axis.'],['Esc','Cancel the move or leave the tool.']] as const,
};
const bindings:Record<VectorCanvasHelpTool,{name:string;rows:readonly KeyRow[]}>={
 edit:{name:'Edit anchors',rows:[
  ['Arrow keys','Move the selected editable anchor and its handles by 1 artboard unit.'],
  ['Shift + Arrow keys','Move the selected editable anchor and its handles by 10 artboard units.'],
  ['Page Up / Page Down','Select the previous or next shown path without leaving the canvas.'],
  ['Alt / Option + drag','Temporarily bypass anchor snapping.'],
 ]},
 hand:{name:'Hand',rows:[['Esc','Leave the Hand tool.']]},
 pen:{name:'Pen',rows:[['Enter','Finish the path if it has enough anchors.'],['Backspace','Undo a draft point.'],['Ctrl or ⌘ + Z','Undo a draft point.'],['Esc','Cancel the draft path.']]},
 pencil:{name:'Pencil',rows:[['Esc','Cancel a stroke or leave Pencil.']]},
 move,groupMove:move,rectangle:shapes,ellipse:shapes,
 transform:{name:'Rotate or scale',rows:[['Shift','Keep scale proportional or snap rotation to 15°.'],['Esc','Cancel the transform or leave the tool.']]},
 measure:{name:'Measure',rows:[['Arrow keys','Move the ruler point by 1 artboard unit.'],['Shift + Arrow keys','Move the point by 10 artboard units.'],['Enter or Space','Place the first or second ruler point.'],['Esc','Clear measurement or leave the ruler.']]},
 marquee:{name:'Marquee',rows:[['Shift + drag','Add paths to the current selection.'],['Esc','Cancel the drag, clear selection, or leave Marquee.']]},
 anchorLasso:{name:'Anchor lasso',rows:[['Shift + lasso','Add anchors to the selection.'],['Alt / Option + lasso','Subtract anchors from the selection.'],['Shift + drag','Constrain movement when dragging selected anchors.'],['Esc','Cancel the current drag or leave the lasso.']]},
};
const history:readonly KeyRow[]=[
 ['Ctrl or ⌘ + Z','Undo a vector edit.'],
 ['Ctrl or ⌘ + Shift + Z','Redo a vector edit.'],
 ['Ctrl or ⌘ + Y','Redo a vector edit.'],
];
export function vectorCanvasHelp(tool:VectorCanvasHelpTool){
 return {active:bindings[tool],history:tool==='pen'?[]:history};
}
export type VectorCanvasHelpKey={key:string;altKey:boolean;ctrlKey:boolean;metaKey:boolean;isComposing:boolean};
/** Only the canvas key handler calls this; global/text field keyboard shortcuts are not intercepted. */
export function isVectorCanvasHelpKey(event:VectorCanvasHelpKey){
 return event.key==='?'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.isComposing;
}

export function vectorCanvasPathDirection(event:VectorCanvasHelpKey&{shiftKey:boolean}): -1|1|undefined{
 if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing)return;
 return event.key==='PageUp'?-1:event.key==='PageDown'?1:undefined;
}
export function vectorCanvasRelativePath(shown:readonly number[],current:number,direction:-1|1):number|undefined{
 if(!shown.length)return;
 const index=shown.indexOf(current);
 if(index<0)return direction===1?shown[0]:shown[shown.length-1];
 return shown[(index+direction+shown.length)%shown.length];
}
