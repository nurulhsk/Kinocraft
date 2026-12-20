import {useEffect,useMemo,useState} from 'react';
import {validateVectorGraphic,vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {
  copySavedVectorGraphic,listSavedVectorGraphics,MAX_VECTOR_LIBRARY_ITEMS,removeSavedVectorGraphic,
  renameSavedVectorGraphic,saveVectorGraphic,VECTOR_GRAPHIC_LIBRARY_KEY,type SavedVectorGraphic,
} from '../utils/vectorGraphicLibrary';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const input='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
type Pending={kind:'open'|'rename'|'remove';id:string};

export function VectorGraphicLibraryPanel({graphic,onOpen,disabled=false}:{
  graphic?:VectorGraphic;
  onOpen:(graphic:VectorGraphic)=>void;
  disabled?:boolean;
}){
  const [items,setItems]=useState<SavedVectorGraphic[]>([]);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [locked,setLocked]=useState(false);
  const [pending,setPending]=useState<Pending>();
  const [name,setName]=useState('');
  const [shown,setShown]=useState(false);
  const ready=useMemo(()=>{
    if(!graphic)return false;
    try{validateVectorGraphic(graphic);return true;}catch{return false;}
  },[graphic]);

  function refresh(){
    try{setItems(listSavedVectorGraphics(window.localStorage));setLocked(false);}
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
      {status&&<p role="status" className="text-xs text-white/80">{status}</p>}
      {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}
      {!locked&&!items.length&&<p className="text-xs text-white/60">No saved drawings yet.</p>}
      {!!items.length&&<ul className="max-h-64 space-y-2 overflow-auto">
        {items.map(item=><li className="space-y-2 rounded-md border border-white/10 p-2" key={item.id}>
          <div className="flex items-center gap-2">
            <img src={vectorDataUrl(item.graphic)} alt="" loading="lazy" className="size-9 shrink-0 rounded bg-[#111720] object-contain"/>
            <span className="min-w-0 break-words text-xs">{item.graphic.title}</span>
          </div>
          {pending?.id!==item.id?<div className="flex flex-wrap gap-1.5">
            <button type="button" className={button} disabled={disabled} onClick={()=>graphic?setPending({kind:'open',id:item.id}):openSaved(item)}>Open editable copy</button>
            <button type="button" className={button} disabled={disabled} onClick={()=>{setName(item.graphic.title);setPending({kind:'rename',id:item.id});}}>Rename</button>
            <button type="button" className={button} disabled={disabled} onClick={()=>setPending({kind:'remove',id:item.id})}>Remove</button>
          </div>:<div className="flex flex-wrap items-center gap-1.5">
            {pending.kind==='rename'?<>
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
