import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canonicalTerms,exactAsset,terms} from './pulseAssetNames';
import {hasVisiblePulsePhoto,isCompiledPulseIllustration,isRealPulsePhoto} from './pulseVisualRetention';
import type {CanvasElement,LibraryAsset,Scene} from '../types/studio';
const raster='data:image/png;base64,iVBORw0KGgo=';
const asset=(id:string,name:string,photo:boolean):LibraryAsset=>({id,name,category:'Visuals',industry:'Imported',description:'',tags:[],isCustom:photo,elementTemplate:{type:photo?'image':'vector-icon',label:name,imageUrl:photo?raster:undefined,lucideIconName:photo?undefined:name,width:20,height:20,color:'#fff',fontSize:20,opacity:1,animation:'none',delay:0}});
const index=(assets:LibraryAsset[])=>assets.map(a=>({asset:a,name:new Set(terms(a.name)),canonicalName:new Set(canonicalTerms(a.name))}));
const key=(a:LibraryAsset)=>a.id;
test('production names canonicalize both Bengali/Hindi asset and query without duplicate aliases',()=>{
 for(const caption of ['জল','পানি','पानी','WATER'])assert.deepEqual(canonicalTerms(caption),['water']);
 assert.deepEqual(canonicalTerms('নদী नदी River'),['river']);assert.deepEqual(canonicalTerms('পৃথিবী पृथ्वी Earth'),['earth']);
 assert.deepEqual(canonicalTerms('জল পানি water'),['water']);
});
test('production exact matching prefers actual raster photo across aliases and rejects unmatched/generic-only',()=>{
 const photo=asset('approved','জল',true),icon=asset('generic','Water',false),other=asset('other','গাছ',true),catalog=index([icon,other,photo]);
 for(const query of ['water','पानी','জল'])assert.equal(exactAsset(catalog,query,new Set(),key)?.id,'approved');
 assert.equal(exactAsset(catalog,'river',new Set(),key,true),undefined);
 assert.equal(exactAsset(catalog,'water',new Set(['approved']),key,true),undefined);
 assert.equal(exactAsset(catalog,'water',new Set(['approved']),key,false)?.id,'generic');
 assert.equal(exactAsset(index([asset('earth','पृथ्वी',true),asset('icon','Globe',false)]),'পৃথিবী',new Set(),key,true)?.id,'earth');
});
test('production visual retention distinguishes true media from vector artwork and hidden photo',()=>{
 const photo=asset('approved','নদী',true).elementTemplate;
 assert.equal(isRealPulsePhoto(photo),true);
 assert.equal(isRealPulsePhoto({...photo,imageUrl:'data:image/svg+xml,%3Csvg/%3E'}),false);
 assert.equal(isRealPulsePhoto({...photo,imageUrl:'https://example.test/icon.svg?size=32'}),false);
 const layer={...photo,id:'photo',x:0,y:0,zIndex:0} as CanvasElement;
 const scene={id:'s',caption:'river',title:'river',duration:3,backgroundType:'solid',backgroundColor:'#000',transition:'cut',elements:[layer]} as Scene;
 assert.equal(hasVisiblePulsePhoto(scene),true);assert.equal(hasVisiblePulsePhoto({...scene,elements:[{...layer,hidden:true}]}),false);
 assert.equal(hasVisiblePulsePhoto({...scene,elements:[{...layer,opacity:0}]}),false);
 assert.equal(hasVisiblePulsePhoto({...scene,elements:[{...layer,clipWindow:{start:3,end:4}}]}),false);
 assert.equal(hasVisiblePulsePhoto({...scene,elements:[],backgroundType:'image',backgroundImage:undefined}),false);
 assert.equal(isCompiledPulseIllustration({...layer,fullBleed:true,label:'Sentence illustration / nature / hero'}),true);
});
