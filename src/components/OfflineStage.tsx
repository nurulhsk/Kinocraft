import React from 'react';
import {createImageReadinessCache} from '../utils/imageReadinessCache';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {StageCanvas} from './StageCanvas';
import {createTimelineIndex} from '../utils/timeline';
import {createDefaultCaptionStyle} from '../utils/captionEngine';
import type {VideoProject} from '../types/studio';

export type LayoutRenderPayload = {
  project: VideoProject;
  fonts: {id:string; data:string}[];
  images: {key:string;data:string}[];
  logicalSize:{width:number;height:number};
};

/** Dedicated page, deliberately does not load the editor, storage or audio playback. */
export function mountOfflineStage() {
  const root = createRoot(document.getElementById('root')!);
  let payload: LayoutRenderPayload | undefined;
  let timeline: ReturnType<typeof createTimelineIndex> | undefined;
  const noop = () => {};
  let ensureImageReady = createImageReadinessCache();
  const stage = document.createElement('style');
  stage.textContent = `html,body,#root {margin:0;padding:0;overflow:hidden;width:100%;height:100%;} [data-testid="video-stage"], [data-testid="video-stage"] * {transition:none !important;}`;
  document.head.append(stage);
  // One macrotask yield lets React passive effects (canvas paints) flush; the
  // screenshot itself then forces layout/paint. Waiting for animation frames
  // here cost ~66ms per frame (4 rAF at 60Hz) with byte-identical output.
  const settleEffects=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
  const api = {
    async init(input:LayoutRenderPayload) {
      ensureImageReady = createImageReadinessCache();
      const images=new Map<string,string>();
      for(const image of input.images){
        const blob=await (await fetch(image.data)).blob();
        images.set(image.key,URL.createObjectURL(blob));
      }
      for(const scene of input.project.scenes){
        if(scene.backgroundImage)scene.backgroundImage=images.get(scene.backgroundImage)??scene.backgroundImage;
        for(const el of scene.elements)if(el.imageUrl)el.imageUrl=images.get(el.imageUrl)??el.imageUrl;
      }
      payload=input;
      timeline=createTimelineIndex(input.project.scenes);
      // Release the base64 transfer strings; the browser owns the decoded assets.
      input.images=[];
      for(const font of input.fonts){
        if(!/^custom-[a-f0-9-]{36}$/.test(font.id))throw Error('Invalid custom font identity');
        const bytes=Uint8Array.from(atob(font.data),c=>c.charCodeAt(0));
        document.fonts.add(await new FontFace(`Kinocraft-${font.id}`,bytes).load());
      }
      input.fonts=[];
      await document.fonts.ready;
    },
    patchColors(sceneIndex:number, patches:{id:string;color:string}[]) {
      if(!payload)throw Error("Layout renderer not initialized");
      const scene=payload.project.scenes[sceneIndex];
      if(!scene)throw Error("Invalid scene");
      for(const patch of patches){const layer=scene.elements.find(e=>e.id===patch.id);if(!layer||layer.locked||layer.hidden||!/^#[0-9a-f]{6}$/i.test(patch.color))throw Error("Invalid color patch");layer.color=patch.color;}
      timeline=createTimelineIndex(payload.project.scenes);
    },
    async frame(time:number) {
      if(!payload)throw Error('Layout renderer not initialized');
      const {project,logicalSize}=payload;
      if(!Number.isFinite(time))throw Error('Invalid frame timestamp');
      const slice=timeline?.at(time);
      if(!slice)throw Error('No scene to render');
      flushSync(()=>root.render(<StageCanvas project={project} projectTime={time} previewAtTime={true}
        strictTimingPreview={1} exportSize={logicalSize} projectName={project.name} aspectRatio={project.aspectRatio}
        scene={slice.scene} previousScene={project.scenes[slice.sceneIndex-1]??null} sceneLocalTime={slice.localTime}
        isPlaying={true} showCaptions={project.showCaptions} captionStyle={project.captionStyle??createDefaultCaptionStyle('karaoke-pill')}
        selectedElementId={null} canUndo={false} canRedo={false} onChangeProjectName={noop} onChangeAspectRatio={noop}
        onToggleCaptions={noop} onUndo={noop} onRedo={noop} onSelectElement={noop} onUpdateElement={noop}
        onDeleteElement={noop} onDropLibraryAsset={noop}/>));
      const node=document.querySelector<HTMLElement>('[data-testid="video-stage"]');
      if(!node)throw Error('Shared stage did not mount');
      await Promise.all(Array.from(node.querySelectorAll('img'),async img=>{
        try{await ensureImageReady(img);}catch{throw Error('Unable to decode a visual asset: '+img.src.slice(0,120));}
      }));
      await document.fonts.ready;
      await settleEffects();
      // CSS pulse/other animations are sampled at the requested project timestamp.
      for(const animation of node.getAnimations({subtree:true})){
        animation.pause(); animation.currentTime=time*1000;
      }
    }
  };
  Object.assign(window,{kinocraftOfflineStage:api});
}
