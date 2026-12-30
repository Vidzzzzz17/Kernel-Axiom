/**
 * Outcome assessment boundary.
 * This deterministic provenance check is not an independent semantic truth oracle.
 */
/** Require concise, evidence-backed outcome assessment before a plan step completes. */
export function validateStepAssessment(value: unknown): { ok: true; evidence: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "Verification evidence must be text." };
  const evidence = value.replace(/\s+/g, " ").trim();
  if (evidence.length < 12 || evidence.length > 1000) return { ok: false, error: "Outcome assessment requires 12–1000 characters of concrete verification evidence." };
  return { ok: true, evidence };
}


export interface VerificationObservation {
  toolName: string;
  output: string;
}

export const READ_ONLY_VERIFICATION_TOOLS = new Set([
  "read_file",
  "list_files",
  "fetch_url",
  "web_search",
  "computer_inspect",
]);

function normalizeEvidenceText(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

/**
 * Deterministic evidence gate: completion must cite a verbatim excerpt from a
 * successful read-only observation produced during the currently running step.
 * This anchors claims to tool output; it is not a semantic truth oracle.
 */
export function assessStepEvidence(
  value: unknown,
  observations: VerificationObservation[],
): { ok: true; evidence: string; sourceTool: string } | { ok: false; error: string } {
  const shape = validateStepAssessment(value);
  if (!shape.ok) return shape;
  const candidates = observations.filter((observation) =>
    READ_ONLY_VERIFICATION_TOOLS.has(observation.toolName) && observation.output.trim().length > 0,
  );
  if (!candidates.length) {
    return { ok: false, error: "No successful read-only verification result exists for this step. Inspect or read the result before completing it." };
  }
  const openingIndex = shape.evidence.search(/["“]/);
  const openingQuote = openingIndex >= 0 ? shape.evidence[openingIndex] : undefined;
  const closingQuote = openingQuote === "“" ? "”" : openingQuote === '"' ? '"' : undefined;
  const closingIndex = closingQuote ? shape.evidence.indexOf(closingQuote, openingIndex + 1) : -1;
  const quotedText = closingIndex > openingIndex
    ? shape.evidence.slice(openingIndex + 1, closingIndex).trim()
    : "";
  if (quotedText.length < 12 || quotedText.length > 300) {
    return { ok: false, error: "Include a verbatim excerpt of at least 12 characters in quotation marks from a read-only tool result." };
  }
  const excerpt = normalizeEvidenceText(quotedText);
  const source = candidates.find((observation) => normalizeEvidenceText(observation.output).includes(excerpt));
  if (!source) {
    return { ok: false, error: "The quoted evidence does not match any read-only tool result observed during this step. Inspect the current state and cite an exact excerpt." };
  }
  return { ok: true, evidence: shape.evidence, sourceTool: source.toolName };
}

/** In-memory provenance for the active task only. A receipt proves the tool's
 * reported outcome, not the semantic truth of all claims in the result. */
export type RuntimeEvidence = { toolName: string; output: string };
export function assessRuntimeEvidence(value: unknown, observations: RuntimeEvidence[]): {ok:true;sourceTool:string}|{ok:false;error:string} {
  if(typeof value!=="string"||!value.trim()||value.length>1000)return {ok:false,error:"Provide bounded verification text quoting actual tool evidence."};
  const excerpts=[...value.matchAll(/["“]([^"”\r\n]{1,300})["”]/g)].map(m=>normalizeEvidenceText(m[1]??"")).filter(Boolean);
  for(const observation of observations){
    const output=normalizeEvidenceText(observation.output);
    if(excerpts.some(excerpt=>excerpt.length>=8?output.includes(excerpt):output===excerpt))return {ok:true,sourceTool:observation.toolName};
  }
  return {ok:false,error:observations.length?"Quote an exact excerpt from a current-step tool result (at least 8 characters, or the complete short result).":"No current-step tool evidence. Inspect/read the result, or report that the task could not be verified."};
}
