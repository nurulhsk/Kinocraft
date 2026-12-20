import assert from 'node:assert/strict';
import {test} from 'node:test';
import {describeVectorMeasurement,snapVectorMeasurePoint,vectorMeasurement} from './vectorMeasure';
test('uses model units and signed clockwise-positive SVG degrees',()=>{
  const a={x:100,y:200},b={x:103,y:204},r=vectorMeasurement(a,b)!;
  assert.equal(r.distance,5);assert.equal(r.dx,3);assert.equal(r.dy,4);
  assert.ok(Math.abs(r.angle!-53.1301023542)<1e-9);
  assert.equal(vectorMeasurement(a,{x:100,y:100})!.angle,-90);
  assert.equal(vectorMeasurement(a,{x:0,y:200})!.angle,180);
});
test('anchors preserve exact coordinates, scale-independent angle and optional labels',()=>{
  const a={x:57.123,y:310.123,anchorLabel:'Path 2, anchor 1'};
  const b={x:61.123,y:310.123,anchorLabel:'Path 2, anchor 2'};
  const r=vectorMeasurement(a,b)!;
  assert.strictEqual(r.from,a);assert.strictEqual(r.to,b);
  assert.equal(r.angle,0);assert.equal(r.distance,4);
});
test('coincident and tiny geometry display without guessing an angle or negative zero',()=>{
  const a={x:100,y:200};
  assert.equal(describeVectorMeasurement(vectorMeasurement(a,a)!), 'Distance 0 units; angle undefined; ΔX 0, ΔY 0.');
  assert.equal(describeVectorMeasurement(vectorMeasurement(a,{x:100,y:199.99999})!),'Distance 0 units; angle -90°; ΔX 0, ΔY 0.');
  assert.equal(vectorMeasurement(a,{x:NaN,y:0}),undefined);
});

test('near anchor locks both coordinates/label with screen-pixel tolerance',()=>{
  const anchors=[{x:100,y:200,anchorLabel:'First'},{x:104,y:198,anchorLabel:'Second'}];
  const point={x:101,y:200};
  assert.strictEqual(snapVectorMeasurePoint(point,anchors,{a:2,b:0,c:0,d:2}),anchors[0]);
  assert.strictEqual(snapVectorMeasurePoint(point,anchors,{a:10,b:0,c:0,d:10}),point);
  assert.strictEqual(snapVectorMeasurePoint({x:104,y:200},anchors,{a:0,b:4,c:-1,d:0}),anchors[1]);
});
