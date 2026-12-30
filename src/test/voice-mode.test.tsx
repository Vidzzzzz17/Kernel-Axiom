import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoiceMode } from "../components/kernel/VoiceMode";
import type { VoiceResult } from "../lib/kernel/bridge";
vi.mock("../components/kernel/Orb",()=>({Orb:()=>null}));
afterEach(()=>{cleanup();delete window.kernel;});
function setup(running=false,hasPending=false){
 let finish!:(result:VoiceResult)=>void;
 const recognize=vi.fn(()=>new Promise<VoiceResult>(resolve=>finish=resolve));
 const cancel=vi.fn(async()=>{});
 Object.defineProperty(window,"kernel",{configurable:true,value:{voice:{status:async()=>({supported:true}),recognize,cancel}}});
 const onSend=vi.fn(),onStop=vi.fn(),onClose=vi.fn(),onReviewApproval=vi.fn();
 render(<VoiceMode running={running} orb="thinking" toolLabel="Working" reply="" hasPending={hasPending} onSend={onSend} onStop={onStop} onClose={onClose} onReviewApproval={onReviewApproval}/>);
 return {recognize,cancel,onSend,onStop,onClose,onReviewApproval,complete:(text:string,confidence=.95)=>finish({status:"recognized",text,confidence})};
}
async function start(){
 const mic=screen.getByRole("button",{name:"Start listening"});
 await waitFor(()=>expect(mic).toBeEnabled());
 fireEvent.click(mic);
}
describe("voice command review and interruption",()=>{
 it("requires a deliberate microphone start and reviews recognized text before dispatch",async()=>{
  const state=setup();expect(state.recognize).not.toHaveBeenCalled();
  await start();expect(state.recognize).toHaveBeenCalledOnce();
  state.complete("Open my notes");
  const text=screen.getByRole("textbox",{name:"Type a message"});
  await waitFor(()=>expect(text).toHaveValue("Open my notes"));
  expect(state.onSend).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Send instruction"}));expect(state.onSend).toHaveBeenCalledWith("Open my notes");
 });
 it("reuses an idle recognizer across explicit turns and releases it on close",async()=>{
  const state=setup();await start();state.complete("First instruction");
  await waitFor(()=>expect(screen.getByRole("textbox",{name:"Type a message"})).toHaveValue("First instruction"));
  expect(state.cancel).not.toHaveBeenCalled();
  await start();expect(state.recognize).toHaveBeenCalledTimes(2);expect(state.cancel).not.toHaveBeenCalled();
  state.complete("Second instruction");
  await waitFor(()=>expect(screen.getByRole("textbox",{name:"Type a message"})).toHaveValue("Second instruction"));
  fireEvent.click(screen.getByRole("button",{name:"Close voice mode"}));expect(state.cancel).toHaveBeenCalledOnce();expect(state.onClose).toHaveBeenCalledOnce();
 });
 it("discards a late voice result after cancellation",async()=>{
  const state=setup();await start();fireEvent.click(screen.getByRole("button",{name:"Cancel listening"}));
  expect(state.cancel).toHaveBeenCalledOnce();state.complete("must not send");
  await waitFor(()=>expect(screen.getByRole("textbox",{name:"Type a message"})).toHaveValue(""));
  expect(state.onSend).not.toHaveBeenCalled();
 });
 it("allows only a clear stop command during pending approval",async()=>{
  const state=setup(true,true);await start();state.complete("stop task");
  await waitFor(()=>expect(state.onStop).toHaveBeenCalledOnce());expect(state.onSend).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Review required approval"}));expect(state.onReviewApproval).toHaveBeenCalledOnce();
 });
});
