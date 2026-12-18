import { describe, expect, it } from "vitest";
import { CameraGrant } from "./camera-policy";
describe("Camera Guide's isolated permission grant",()=>{
 it("requires explicit focused selection, denies microphone/mixed requests and other panels",()=>{
  const g=new CameraGrant();
  expect(g.permit(1,true,["video"],0)).toBe(false);
  expect(()=>g.prepare(1,false,0)).toThrow();
  g.prepare(1,true,0);
  expect(g.permit(2,true,["video"],1)).toBe(false);
  expect(g.permit(1,false,["video"],1)).toBe(false);
  expect(g.permit(1,true,["audio","video"],1)).toBe(false);
  expect(g.permit(1,true,["audio"],1)).toBe(false);
  expect(g.permit(1,true,["video"],1)).toBe(true);
  expect(g.permit(1,true,["video"],2)).toBe(false);
  g.ready(1,true,2);
  expect(g.active(1,true)).toBe(true);
  expect(g.active(1,false)).toBe(false);
  expect(g.active(2,true)).toBe(false);
  g.stop();
  expect(g.active(1,true)).toBe(false);
  expect(g.pendingOrActive).toBe(false);
 });
 it("rejects expired/late camera starts and revokes previous permission",()=>{
  const g=new CameraGrant();g.prepare(1,true,0);
  expect(g.permit(1,true,["video"],15001)).toBe(false);g.stop();
  g.prepare(1,true,100);expect(g.permit(1,true,["video"],110)).toBe(true);
  expect(()=>g.ready(1,true,15101)).toThrow();
  g.stop();expect(()=>g.ready(1,true,111)).toThrow();
 });
});
