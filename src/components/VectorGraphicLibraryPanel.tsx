import {VectorGraphicLibraryBackupPanel} from './VectorGraphicLibraryBackupPanel';
import {useEffect,useMemo,useRef,useState} from 'react';
import {placeSavedDrawing,savedDrawingCenter} from '../utils/vectorPlaceSavedDrawing';
import {downloadKinoVectorDocument} from '../utils/vectorForgeDocument';
import {validateVectorGraphic,vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {
  copySavedVectorGraphic,filterSavedVectorGraphics,listSavedVectorGraphics,listVectorLibraryCategories,MAX_VECTOR_CATEGORY_CHARS,MAX_VECTOR_LIBRARY_ITEMS,removeSavedVectorGraphic,
  renameSavedVectorGraphic,saveVectorGraphic,setSavedVectorCategory,updateSavedVectorGraphic,VECTOR_GRAPHIC_LIBRARY_KEY,type SavedVectorGraphic,
} from '../utils/vectorGraphicLibrary';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const input='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
type Pending={kind:'open'|'rename'|'remove'|'place'|'category';id:string}
  | {kind:'update';id:string;saved:SavedVectorGraphic;draft:VectorGraphic};

export function VectorGraphicLibraryPanel({graphic,onOpen,onPlace,disabled=false}:{
  graphic?:VectorGraphic;
  onOpen:(graphic:VectorGraphic)=>void;
  onPlace:(graphic:VectorGraphic,index:number)=>void;
  disabled?:boolean;
}){
  const [items,setItems]=useState<SavedVectorGraphic[]>([]);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [locked,setLocked]=useState(false);
  const [pending,setPending]=useState<Pending>();
  const [name,setName]=useState('');
  const [center,setCenter]=useState({x:'',y:''});
  const [shown,setShown]=useState(false);
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('');
  const [categoryDraft,setCategoryDraft]=useState('');
  const topics=useMemo(()=>listVectorLibraryCategories(items),[items]);
  const selectedCategory=category==='uncategorized'||topics.some(topic=>topic.id===category)?category:'';
  const visible=useMemo(()=>filterSavedVectorGraphics(items,query,selectedCategory),[items,query,selectedCategory]);
  const downloads=useRef(new Set<string>());
  useEffect(()=>{
    const urls=downloads.current;
    return()=>{for(const url of urls)URL.revokeObjectURL(url);urls.clear();};
  },[]);
  const ready=useMemo(()=>{
    if(!graphic)return false;
    try{validateVectorGraphic(graphic);return true;}catch{return false;}
  },[graphic]);

  function refresh(){
    try{
      const fresh=listSavedVectorGraphics(window.localStorage);
      setItems(fresh);setLocked(false);
      const options=listVectorLibraryCategories(fresh);
      setCategory(selected=>selected==='uncategorized'||options.some(topic=>topic.id===selected)?selected:'');
    }
    catch(problem){
      setItems([]);setLocked(true);
      setError(problem instanceof Error?problem.message:'Saved drawings cannot be read.');
    }
  }
  useEffect(()=>{
    if(!shown)return;
    refresh();
    const onStorage=(event:StorageEvent)=>{
      if(event.key===null||event.key===VECTOR_GRAPHIC_LIBRARY_KEY){setPending(undefined);refresh();}
    };
    window.addEventListener('storage',onStorage);
    return()=>window.removeEventListener('storage',onStorage);
  },[shown]);

  function run(action:()=>void,message:string){
    setStatus('');setError('');
    try{action();setPending(undefined);setStatus(message);refresh();}
    catch(problem){setError(problem instanceof Error?problem.message:'The local drawing library could not be updated.');}
  }
  function openSaved(item:SavedVectorGraphic){
    run(()=>onOpen(copySavedVectorGraphic(window.localStorage,item.id)),'Opened an editable copy. The saved original is unchanged.');
  }

  function beginPlace(item:SavedVectorGraphic){
    const origin=savedDrawingCenter(item.graphic);
    setStatus('');setError('');
    setCenter({x:String(origin.x),y:String(origin.y)});
    setPending({kind:'place',id:item.id});
  }
  function place(id:string){
    if(!graphic||!center.x.trim()||!center.y.trim())return;
    run(()=>{
      const source=copySavedVectorGraphic(window.localStorage,id);
      const incoming=placeSavedDrawing(graphic,source,{x:Number(center.x),y:Number(center.y)});
      onPlace(incoming.graphic,incoming.index);
    },'Placed an editable copy above the current artwork.');
  }
  function exportSaved(id:string){
    run(()=>{
      // Reread this specific ID rather than sharing a potentially stale preview.
      const output=downloadKinoVectorDocument(copySavedVectorGraphic(window.localStorage,id));
      const url=URL.createObjectURL(new Blob([output.json],{type:'application/json;charset=utf-8'}));
      const urls=downloads.current;
      urls.add(url);
      const anchor=document.createElement('a');anchor.href=url;anchor.download=output.filename;
      try{document.body.append(anchor);anchor.click();}
      finally{anchor.remove();window.setTimeout(()=>{urls.delete(url);URL.revokeObjectURL(url);},30_000);}
    },'Saved drawing downloaded. The open drawing is unchanged.');
  }

  return <section aria-label="Saved vector drawings" className="space-y-2 border-t border-white/15 pt-3">
    <button type="button" className={button} aria-expanded={shown} onClick={()=>{setError('');setStatus('');setPending(undefined);setShown(!shown);}}>
      Saved drawings
    </button>
    {shown&&<>
      <p className="text-xs text-white/65">Keep up to {MAX_VECTOR_LIBRARY_ITEMS} editable drawings in this browser. Reopening makes a copy.</p>
      <button type="button" className={button} disabled={disabled||locked||!ready||items.length>=MAX_VECTOR_LIBRARY_ITEMS}
        onClick={()=>{if(graphic)run(()=>{saveVectorGraphic(window.localStorage,graphic);},'Drawing saved in this browser.');}}>
        Save current drawing
      </button>
      <VectorGraphicLibraryBackupPanel count={items.length} onRestored={refresh} disabled={disabled||locked}/>
      {status&&<p role="status" className="text-xs text-white/80">{status}</p>}
      {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}
      {!locked&&!items.length&&<p className="text-xs text-white/60">No saved drawings yet.</p>}
      {!!items.length&&<div className="flex flex-wrap items-center gap-2">
        <label className="text-xs">Find saved drawings <input type="search" aria-label="Find saved drawings" className={input} maxLength={100} value={query}
          onChange={event=>{setPending(undefined);setQuery(event.target.value);}}/></label>
        <label className="text-xs">Drawing category <select aria-label="Drawing category" className={input} value={selectedCategory}
          onChange={event=>{setPending(undefined);setCategory(event.target.value);}}>
          <option value="">All categories</option><option value="uncategorized">Uncategorized</option>
          {topics.map(topic=><option key={topic.id} value={topic.id}>{topic.label}</option>)}
        </select></label>
        {query&&<button type="button" className={button} onClick={()=>{setPending(undefined);setQuery('');}}>Clear search</button>}
      </div>}
      {!!items.length&&!visible.length&&<p className="text-xs text-white/60">{selectedCategory?'No saved drawings match these filters.':'No saved drawings match this search.'}</p>}
      {!!visible.length&&<ul className="max-h-64 space-y-2 overflow-auto">
        {visible.map(item=><li className="space-y-2 rounded-md border border-white/10 p-2" key={item.id}>
          <div className="flex items-center gap-2">
            <img src={vectorDataUrl(item.graphic)} alt="" loading="lazy" className="size-9 shrink-0 rounded bg-[#111720] object-contain"/>
            <div className="min-w-0 break-words text-xs"><span>{item.graphic.title}</span>
              {item.category&&<span className="ml-2 rounded border border-white/15 px-1 text-white/75">{item.category}</span>}
            </div>
          </div>
          {pending?.id!==item.id?<div className="flex flex-wrap gap-1.5">
            <button type="button" className={button} disabled={disabled} onClick={()=>graphic?setPending({kind:'open',id:item.id}):openSaved(item)}>Open editable copy</button>
            {graphic&&<button type="button" className={button} disabled={disabled} onClick={()=>beginPlace(item)}>Place copy</button>}
            {graphic&&<button type="button" className={button} disabled={disabled||!ready} onClick={()=>{
              setStatus('');setError('');setPending({kind:'update',id:item.id,saved:item,draft:graphic});
            }}>Update saved copy</button>}
            <button type="button" className={button} disabled={disabled} onClick={()=>exportSaved(item.id)}>Download editable file</button>
            <button type="button" className={button} disabled={disabled} onClick={()=>{setCategoryDraft(item.category??'');setPending({kind:'category',id:item.id});}}>Set category</button>
            <button type="button" className={button} disabled={disabled} onClick={()=>{setName(item.graphic.title);setPending({kind:'rename',id:item.id});}}>Rename</button>
            <button type="button" className={button} disabled={disabled} onClick={()=>setPending({kind:'remove',id:item.id})}>Remove</button>
          </div>:<div className="flex flex-wrap items-center gap-1.5">
            {pending.kind==='update'?<>
              <p className="basis-full text-xs">Replace the saved artwork in <strong>{pending.saved.graphic.title}</strong> with the open drawing <strong>{pending.draft.title}</strong>? Its saved name and category stay the same. The previous saved artwork will be replaced.</p>
              {graphic!==pending.draft&&<p role="status" className="basis-full text-xs">The open drawing changed. Cancel and review it again.</p>}
              <button type="button" className={button} disabled={disabled||graphic!==pending.draft}
                onClick={()=>{if(graphic===pending.draft)run(()=>updateSavedVectorGraphic(window.localStorage,pending.saved,pending.draft),'Saved copy is up to date. The open drawing is unchanged.');}}>Confirm update saved copy</button>
            </>:pending.kind==='category'?<>
              <label className="text-xs">Category name <input aria-label="Category name" className={input} maxLength={MAX_VECTOR_CATEGORY_CHARS}
                value={categoryDraft} onChange={event=>setCategoryDraft(event.target.value)}/></label>
              <button type="button" className={button} disabled={disabled} onClick={()=>run(()=>{
                setSavedVectorCategory(window.localStorage,item.id,categoryDraft);
              },categoryDraft.trim()?'Category saved.':'Category cleared.')}>Save category</button>
              <span className="text-xs">Leave blank to remove the category.</span>
            </>:pending.kind==='place'?<>
              <span className="text-xs basis-full">Place above existing layers. X and Y set the center of the saved path anchors in artboard units.</span>
              {(['x','y'] as const).map(axis=><label key={axis} className="text-xs">{axis.toUpperCase()} <input type="number"
                aria-label={'Placement center '+axis.toUpperCase()} min={0} max={1000} step="any" className={input+' w-24'} value={center[axis]}
                onChange={event=>setCenter({...center,[axis]:event.target.value})}/></label>)}
              <button type="button" className={button} disabled={disabled||!graphic||!center.x.trim()||!center.y.trim()}
                onClick={()=>place(item.id)}>Insert editable copy</button>
            </>:pending.kind==='rename'?<>
              <input aria-label="Saved drawing name" className={input} maxLength={100} value={name} onChange={event=>setName(event.target.value)}
                onKeyDown={event=>{if(event.key==='Enter'&&name.trim()&&!disabled){event.preventDefault();run(()=>renameSavedVectorGraphic(window.localStorage,item.id,name),'Drawing renamed.');}}}/>
              <button type="button" className={button} disabled={disabled||!name.trim()} onClick={()=>run(()=>renameSavedVectorGraphic(window.localStorage,item.id,name),'Drawing renamed.')}>Save name</button>
            </>:pending.kind==='remove'?<>
              <span className="text-xs">Remove this saved copy?</span>
              <button type="button" className={button} disabled={disabled} onClick={()=>run(()=>removeSavedVectorGraphic(window.localStorage,item.id),'Saved copy removed.')}>Confirm remove</button>
            </>:<>
              <span className="text-xs">Replace the current drawing in the editor?</span>
              <button type="button" className={button} disabled={disabled} onClick={()=>openSaved(item)}>Confirm open</button>
            </>}
            <button type="button" className={button} onClick={()=>setPending(undefined)}>Cancel</button>
          </div>}
        </li>)}
      </ul>}
    </>}
  </section>;
}
