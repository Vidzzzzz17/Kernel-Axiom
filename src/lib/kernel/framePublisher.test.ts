import { describe,it,expect,vi } from "vitest";
import { createFramePublisher } from "./framePublisher";
describe("streaming visual updates",()=>{
 it("coalesces rapid tokens, publishes the latest text without delay for status, cancels stale frames",()=>{
  const callbacks=new Map<number,()=>void>();let id=0;let text="";
  const publish=vi.fn(()=>text),p=createFramePublisher(publish,cb=>{callbacks.set(++id,cb);return id;},i=>{callbacks.delete(i);});
  for(let i=0;i<100;i++){text+="x";p.queue();}
  expect(callbacks.size).toBe(1);expect(publish).not.toHaveBeenCalled();
  const frame=callbacks.get(1)!;callbacks.delete(1);frame();expect(publish).toHaveReturnedWith("x".repeat(100));
  text+="!";p.queue();p.immediate();expect(publish).toHaveBeenCalledTimes(2);expect(publish).toHaveLastReturnedWith("x".repeat(100)+"!");expect(callbacks.size).toBe(0);
  p.queue();p.close();expect(callbacks.size).toBe(0);p.immediate();expect(publish).toHaveBeenCalledTimes(2);
 });
});
