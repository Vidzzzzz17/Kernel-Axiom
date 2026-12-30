import { describe, expect, it } from "vitest";
import { isVoiceStopCommand } from "./voice-command";
describe("voice interruption",()=>{
  it("only accepts exact high-confidence local stop phrases",()=>{
    expect(isVoiceStopCommand("Stop Axiom!",.9)).toBe(true);
    expect(isVoiceStopCommand("cancel task",.8)).toBe(true);
    expect(isVoiceStopCommand("stop task",.4)).toBe(false);
    expect(isVoiceStopCommand("do not stop task",.99)).toBe(false);
    expect(isVoiceStopCommand("Allow once",1)).toBe(false);
    expect(isVoiceStopCommand("stop listening",1)).toBe(false);
  });
});
