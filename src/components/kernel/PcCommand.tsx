import { useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, Monitor, Square, X } from "lucide-react";

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  abort(): void;
};

export function PcCommand({ enabled, running, blocked, label, onSend, onClose, onSetup, onStop }: {
  enabled: boolean;
  running: boolean;
  blocked: boolean;
  label?: string | undefined;
  onSend: (text: string) => void;
  onClose: () => void;
  onSetup: () => void;
  onStop: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const recognizer = useRef<Recognition | null>(null);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const speech = window as unknown as Record<string, (new () => Recognition) | undefined>;
  const Speech = speech["SpeechRecognition"] ?? speech["webkitSpeechRecognition"];

  function endDictation() {
    const session = recognizer.current;
    recognizer.current = null;
    if (session) {
      session.onresult = session.onend = session.onerror = null;
      try { session.abort(); } catch { /* already ended */ }
    }
    setListening(false);
  }

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    const cancelOnHide = () => { if (document.hidden) endDictation(); };
    document.addEventListener("visibilitychange", cancelOnHide);
    return () => {
      document.removeEventListener("visibilitychange", cancelOnHide);
      const session = recognizer.current;
      recognizer.current = null;
      if (session) {
        session.onresult = session.onend = session.onerror = null;
        try { session.abort(); } catch { /* already ended */ }
      }
      node?.close();
    };
  }, []);

  function dictate() {
    if (recognizer.current) { endDictation(); return; }
    if (!Speech) return;
    const previous = draft;
    const session = new Speech();
    session.continuous = false;
    session.interimResults = false;
    session.onresult = (event) => {
      if (recognizer.current !== session) return;
      const text = Array.from(event.results).filter(result => result.isFinal)
        .map(result => result[0].transcript.trim()).filter(Boolean).join(" ");
      if (text) setDraft([previous.trim(), text].filter(Boolean).join(" ").slice(0, 2000));
    };
    session.onend = () => { if (recognizer.current === session) endDictation(); };
    session.onerror = () => {
      if (recognizer.current !== session) return;
      endDictation();
      setNotice("Dictation is unavailable. You can still type.");
    };
    recognizer.current = session;
    setNotice("");
    try { session.start(); setListening(true); }
    catch { endDictation(); setNotice("Couldn’t start dictation. You can still type."); }
  }

  return (
    <dialog ref={dialog} aria-labelledby="pc-command-title"
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/25"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <form className="space-y-4 p-5" onSubmit={(event) => {
        event.preventDefault();
        if (listening || blocked || !enabled || !draft.trim()) return;
        onSend(draft.trim());
      }}>
        <header className="flex items-center gap-3">
          <Monitor className="size-5" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 id="pc-command-title" className="text-base font-semibold">PC Command</h2>
            <p role="status" className="mt-0.5 truncate text-xs text-muted-foreground">{enabled
              ? running ? label || "Task running" : "Ready · Windows control on"
              : "Windows control off"}</p>
          </div>
          <button type="button" aria-label="Close PC Command" className="rounded-lg p-2 hover:bg-muted" onClick={onClose}>
            <X className="size-4" aria-hidden />
          </button>
        </header>
        <textarea autoFocus aria-label="PC command draft" rows={3} maxLength={2000}
          className="w-full resize-none rounded-xl border border-border bg-transparent p-3 text-sm"
          placeholder="Describe what to do in the open app…" value={draft} disabled={listening}
          onChange={(event) => setDraft(event.target.value)} />
        <p className="text-xs text-muted-foreground">
          {listening ? "Listening. Speech is added to your draft, not sent."
            : notice || (blocked ? "Finish or stop the current task first." : "Axiom asks before inspecting or acting. Dictation may use your system’s online speech service.")}
        </p>
        <footer className="flex flex-wrap items-center gap-2">
          {Speech && <button type="button" disabled={!enabled} onClick={dictate}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50">
            <Mic className="size-4" aria-hidden />{listening ? "Stop dictation" : "Dictate"}
          </button>}
          {enabled ? <button type="button" onClick={onStop}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-destructive">
            <Square className="size-3" aria-hidden /> Stop PC
          </button> : <button type="button" onClick={onSetup}
            className="rounded-lg border border-border px-3 py-2 text-sm">Open PC setup</button>}
          <button type="submit" disabled={!enabled || !draft.trim() || listening || blocked}
            className="ml-auto inline-flex items-center gap-2 rounded-lg bg-foreground px-3 py-2 text-sm text-background disabled:opacity-45">
            {running ? "Steer" : "Send"}<ArrowUp className="size-4" aria-hidden />
          </button>
        </footer>
        <p className="text-[11px] text-muted-foreground">Ctrl+Alt+Esc stops Windows control. Esc closes this panel.</p>
      </form>
    </dialog>
  );
}
