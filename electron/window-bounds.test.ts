import { describe, it, expect } from "vitest";
import { recoverWindowBounds } from "./window-bounds";
const primary = { x: 0, y: 0, width: 1366, height: 728 };
const left = { x: -1280, y: 0, width: 1280, height: 800 };
describe("main window geometry recovery", () => {
  it.each([null, [], {}, "bad", {x:0,y:0,width:-1,height:500}])("recovers corrupt or incomplete geometry %s", saved => {
    const b = recoverWindowBounds(saved, primary, [primary]);
    expect(b).toEqual({ x: 43, y: 0, width: 1280, height: 728, maximized:false });
  });
  it("keeps a valid negative-coordinate monitor", () => {
    expect(recoverWindowBounds({ x:-1200,y:15,width:1000,height:670,maximized:true },primary,[primary,left])).toEqual({x:-1200,y:15,width:1000,height:670,maximized:true});
  });
  it("brings a disconnected monitor's saved window back", () => {
    expect(recoverWindowBounds({ x:4500,y:0,width:1600,height:900 },primary,[primary])).toEqual({ x:0,y:0,width:1366,height:728,maximized:false });
  });
  it("clamps a partially visible or oversized window into its work area", () => {
    expect(recoverWindowBounds({ x:1000,y:200,width:1200,height:650 },primary,[primary])).toEqual({x:166,y:78,width:1200,height:650,maximized:false});
  });
  it("fits main window to a smaller display instead of forcing a clipped minimum", () => {
    const small={x:0,y:0,width:800,height:500};
    expect(recoverWindowBounds(null,small,[small])).toEqual({...small,maximized:false});
  });
});
