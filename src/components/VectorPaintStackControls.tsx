import {DEFAULT_VECTOR_PATTERN} from '../utils/vectorPattern';
import {VectorPatternControls} from './VectorPatternControls';
import {useState} from 'react';
import {MAX_VECTOR_PAINTS,moveVectorPaint,type VectorPaintEntry} from '../utils/vectorPaintStack';
import {VectorGradientControls} from './VectorGradientControls';
import {VectorStrokeControls} from './VectorStrokeControls';

export function VectorPaintStackControls({stack,closed,onChange}:{
  stack:VectorPaintEntry[];closed:boolean;onChange:(stack:VectorPaintEntry[])=>void;
}){
  const [orderVersion,setOrderVersion]=useState(0);
  const change=(index:number,updated:VectorPaintEntry)=>onChange(stack.map((entry,i)=>i===index?updated:entry));
  function reorder(index:number,to:number){
    setOrderVersion(orderVersion+1);
    onChange(moveVectorPaint(stack,index,to));
  }
  function add(kind:VectorPaintEntry['kind']){
    if(stack.length>=MAX_VECTOR_PAINTS||(kind!=='stroke'&&!closed))return;
    const next:VectorPaintEntry=kind==='fill'?{kind:'fill',color:'#1f766c'}:kind==='gradient'?
      {kind:'gradient',gradient:{from:'#1f766c',to:'#0d263f',angle:90}}:kind==='pattern'?{kind:'pattern',pattern:{...DEFAULT_VECTOR_PATTERN}}:{kind:'stroke',stroke:'#66e0c2',width:6};
    onChange([...stack,next]);
  }
  return <fieldset className="space-y-2">
    <legend>Paint stack</legend>
    <p className="text-xs">Treatments are listed back to front.</p>
    {!closed&&<p className="text-xs">Open paths display strokes only. Fills return when you close the path.</p>}
    <ol className="space-y-2" key={orderVersion}>
      {stack.map((p,index)=><li key={index} className="border-t border-white/10 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <label><input type="checkbox" checked={p.enabled!==false}
            onChange={e=>change(index,{...p,enabled:e.target.checked?undefined:false})}/> {index+1}. {p.kind}</label>
          <button type="button" disabled={index===0} onClick={()=>reorder(index,index-1)}>Move back</button>
          <button type="button" disabled={index===stack.length-1} onClick={()=>reorder(index,index+1)}>Move front</button>
          <button type="button" disabled={stack.length<=1} onClick={()=>{setOrderVersion(orderVersion+1);onChange(stack.filter((_,i)=>i!==index));}}>Remove</button>
        </div>
        {p.kind==='stroke'?<>
          <label>Stroke color <input type="color" value={p.stroke} onChange={e=>change(index,{...p,stroke:e.target.value})}/></label>
          <label>Stroke width <input type="range" min={0} max={80} value={p.width} onChange={e=>change(index,{...p,width:Number(e.target.value)})}/><output>{p.width}</output></label>
          <VectorStrokeControls width={p.width} style={p.strokeStyle} onChange={strokeStyle=>change(index,{...p,strokeStyle})}/>
        </>:<>
          {p.kind==='fill'?<label>Fill color <input type="color" value={p.color} onChange={e=>change(index,{...p,color:e.target.value})}/></label>:
            p.kind==='gradient'?<VectorGradientControls gradient={p.gradient} onChange={gradient=>change(index,{...p,gradient})}/>:<VectorPatternControls pattern={p.pattern} onChange={pattern=>change(index,{...p,pattern})}/>}
          <label>Fill opacity <input type="range" min={0} max={100} value={Math.round((p.opacity??1)*100)}
            onChange={e=>change(index,{...p,opacity:Number(e.target.value)/100})}/><output>{Math.round((p.opacity??1)*100)}%</output></label>
        </>}
      </li>)}
    </ol>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!closed||stack.length>=MAX_VECTOR_PAINTS} onClick={()=>add('fill')}>Add solid fill</button>
      <button type="button" disabled={!closed||stack.length>=MAX_VECTOR_PAINTS} onClick={()=>add('gradient')}>Add gradient fill</button>
      <button type="button" disabled={!closed||stack.length>=MAX_VECTOR_PAINTS} onClick={()=>add('pattern')}>Add pattern fill</button>
      <button type="button" disabled={stack.length>=MAX_VECTOR_PAINTS} onClick={()=>add('stroke')}>Add stroke</button>
    </div>
  </fieldset>;
}
