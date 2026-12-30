import { describe, expect, it } from "vitest";
import { assessStepEvidence, assessRuntimeEvidence, validateStepAssessment } from "./agent-assessment";

describe("agent outcome assessment boundary", () => {
  it("requires bounded concrete evidence for deterministic evidence validation", () => {
    expect(validateStepAssessment("")).toMatchObject({ ok: false });
    expect(validateStepAssessment("The saved file exists and matches the requested content.")).toMatchObject({ ok: true });
    expect(validateStepAssessment("x".repeat(1001))).toMatchObject({ ok: false });
  });

  it("requires completion evidence to quote an observed read-only result from the active step", () => {
    const observations = [{ toolName: "read_file", output: "Build completed successfully and output matches the expected configuration." }];
    expect(assessStepEvidence("The file looks good.", observations)).toMatchObject({ ok: false });
    expect(assessStepEvidence('Verified because "output matches the expected configuration".', observations)).toMatchObject({ ok: true, sourceTool: "read_file" });
    expect(assessStepEvidence('Verified because "the output is definitely correct".', observations)).toMatchObject({ ok: false });
    expect(assessStepEvidence('Verified because "output matches the expected configuration".', [])).toMatchObject({ ok: false });
    expect(assessStepEvidence('Verified because "output matches the expected configuration".', [{ toolName: "write_file", output: "output matches the expected configuration" }])).toMatchObject({ ok: false });
  });
});

it("accepts complete short results and current action receipts, rejects fabricated excerpts",()=>{
  expect(assessRuntimeEvidence('Result "4"',[{toolName:"read_file",output:"4"}])).toMatchObject({ok:true});
  expect(assessRuntimeEvidence('Result "4"',[{toolName:"read_file",output:"123456"}])).toMatchObject({ok:false});
  expect(assessRuntimeEvidence('Verified "Readback matched requested contents."',[{toolName:"write_file",output:"Wrote 4 characters. Readback matched requested contents."}])).toMatchObject({ok:true,sourceTool:"write_file"});
  expect(assessRuntimeEvidence('Verified "fabricated result"',[{toolName:"read_file",output:"Actual observed output"}])).toMatchObject({ok:false});
});
