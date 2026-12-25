import {PULSE_FILM_STYLES,normalizePulseFilmStyle,type PulseFilmStyle} from '../utils/pulseFilmStyle';
import {PULSE_FILM_CATALOG,PULSE_FILM_REFERENCE_URL,FILM_REFERENCE_COUNT} from '../utils/pulseFilmCatalog';
export function PulseFilmStyleSelect({value,onChange,label='PulseCut film style',className='w-full px-3 py-2 rounded-lg bg-[#141822] border border-[#2A3142] text-[#F4F6F8]'}:{value:PulseFilmStyle;onChange:(value:PulseFilmStyle)=>void;label?:string;className?:string}){
 const categories=[...new Set(PULSE_FILM_CATALOG.map(v=>v.category))];
 const selected=PULSE_FILM_STYLES.find(s=>s.id===value);
 return <div className="space-y-1">
  <label className="block text-xs">Film style
   <select aria-label={label} value={value} className={className} onChange={e=>onChange(normalizePulseFilmStyle(e.target.value))}>
    <optgroup label="PulseCut native direction">{PULSE_FILM_STYLES.filter(s=>!s.id.startsWith('reference-')).map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</optgroup>
    {categories.map(category=><optgroup key={category} label={category}>{PULSE_FILM_CATALOG.filter(s=>s.category===category).map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</optgroup>)}
   </select>
  </label>
  <p className="text-xs text-[#9AA3B2]">{selected?.description}</p>
  <p className="text-xs text-[#9AA3B2]">{FILM_REFERENCE_COUNT} source-inspired treatments · original native rendering, not imported demo films. <a className="underline" href={PULSE_FILM_REFERENCE_URL} target="_blank" rel="noreferrer">References</a></p>
 </div>;
}
