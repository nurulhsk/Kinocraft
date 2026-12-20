import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {VectorMeasureOverlay,VectorMeasureReadout} from './VectorMeasureOverlay';
import {vectorMeasurement} from '../utils/vectorMeasure';
const from={x:100,y:200,anchorLabel:'Anchor 1'},to={x:103,y:204};
test('editor ruler renders dashed and noninteractive, without a result until picking starts',()=>{
  assert.equal(renderToStaticMarkup(createElement(VectorMeasureOverlay,{})),'');
  const markup=renderToStaticMarkup(createElement(VectorMeasureOverlay,{from,to,preview:true,unitsPerPixel:2}));
  assert.match(markup,/pointer-events="none"/);
  assert.match(markup,/stroke-dasharray="6 4"/);
  assert.match(markup,/r="8"/);
});
test('readout suppresses live preview announcements and announces the finished model measurement',()=>{
  const props={measurement:vectorMeasurement(from,to),onReset:()=>{}};
  const preview=renderToStaticMarkup(createElement(VectorMeasureReadout,{...props,preview:true}));
  const final=renderToStaticMarkup(createElement(VectorMeasureReadout,{...props,preview:false}));
  assert.match(preview,/aria-live="off"/);
  assert.match(final,/aria-live="polite"/);
  assert.match(final,/Distance 5 units; angle 53.13°; ΔX 3, ΔY 4/);
  assert.match(final,/Anchor 1/);
});
