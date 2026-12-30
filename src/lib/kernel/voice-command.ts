/** Only a small exact vocabulary can interrupt work. Speech never grants approval. */
export function isVoiceStopCommand(text: string, confidence: number): boolean {
  if (!Number.isFinite(confidence) || confidence < 0.65) return false;
  const normalized = text.trim().toLowerCase().replace(/[.!?]+$/,"").replace(/\s+/g," ");
  return normalized === "stop axiom" || normalized === "stop task" || normalized === "cancel task";
}
