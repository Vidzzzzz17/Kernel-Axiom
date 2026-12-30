import assert from "node:assert/strict";
import { test } from "node:test";
import { coversPoint, overlayCorners,findOverlayPosition } from "./overlay-placement.ts";
test("default corner placement keeps the visible Stop panel on-screen",()=>{
 const area={x:0,y:0,width:1024,height:768},size={width:410,height:146};
 assert.deepEqual(overlayCorners(area,size)[0],{x:602,y:12});
});
test("move only our overlay away from a validated physical click, including separate negative-coordinate displays",()=>{
 const area={x:-1024,y:0,width:1024,height:768},bounds={x:-800,y:300,width:410,height:146};
 const point={x:-700,y:350};
 assert(coversPoint(bounds,point));const position=findOverlayPosition(bounds,[area],point);assert(position);
 assert(!coversPoint({...bounds,...position},point));
 assert.deepEqual(findOverlayPosition(bounds,[area],{x:-1000,y:10}),{x:bounds.x,y:bounds.y});
 assert.equal(findOverlayPosition({x:0,y:0,width:410,height:146},[{x:0,y:0,width:410,height:146}],{x:100,y:100}),null);
});
