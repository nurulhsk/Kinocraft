import React from 'react';
import {AbsoluteFill, Composition, registerRoot, useCurrentFrame} from 'remotion';
import {gsap} from 'gsap';
import {sampleTrack} from './contract.mjs';
const ease=gsap.parseEase('power2.inOut');
function Graphics({spec}: {spec:any}){
 const frame=useCurrentFrame();
 return <AbsoluteFill style={{backgroundColor:spec.background}}><svg width="100%" height="100%" viewBox={`0 0 ${spec.width} ${spec.height}`}>
 {spec.layers.filter((l:any)=>frame>=l.start&&frame<l.end).map((l:any)=>{
 const p=(frame-l.start)/Math.max(1,l.end-l.start-1);const v=(k:string,d:number)=>sampleTrack(l.motion[k],p,ease)??d;
 return <g key={l.id} opacity={v('opacity',1)} transform={`translate(${l.x+v('x',0)} ${l.y+v('y',0)}) rotate(${v('rotation',0)}) scale(${v('scale',1)})`}>
 {l.kind==='rect'?<rect width={l.width} height={l.height} fill={l.fill}/>:l.kind==='circle'?<ellipse cx={l.width/2} cy={l.height/2} rx={l.width/2} ry={l.height/2} fill={l.fill}/>:<text x={0} y={l.fontSize} fontSize={l.fontSize} fontFamily="sans-serif" fill={l.fill}>{l.text}</text>}
 </g>})}</svg></AbsoluteFill>;
}
const defaults={width:1280,height:720,fps:60,durationFrames:180,background:'#101820',layers:[]};
function Root(){return <Composition id="KinocraftGraphics" component={Graphics} width={1280} height={720} fps={60} durationInFrames={180} defaultProps={{spec:defaults}} calculateMetadata={({props})=>({width:props.spec.width,height:props.spec.height,fps:props.spec.fps,durationInFrames:props.spec.durationFrames})}/>}
registerRoot(Root);
