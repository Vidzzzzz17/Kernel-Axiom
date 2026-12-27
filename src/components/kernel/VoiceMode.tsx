import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Mic, MicOff, Search, Send, X } from "lucide-react";
import type { OrbState } from "@/lib/kernel/types";
import { cn } from "@/lib/utils";
import { Orb } from "./Orb";
import { IconButton } from "./ui";

type SR = {
  continuous: boolean;
  interimResults: boolean;
  onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
  onend: () => void;
  onerror?: (e: { error?: string }) => void;
  start(): void;
  stop(): void;
};

export function VoiceMode({
  running,
  orb,
  toolLabel,
  reply,
  onSend,
  onClose,
}: {
  running: boolean;
  orb: OrbState;
  toolLabel: string;
  reply: string;
  onSend: (t: string) => void;
  onClose: () => void;
}) {
  const [listening, setListening] = useState(false);
  const [finalText, setFinal] = useState("");
  const [interim, setInterim] = useState("");
  const [spoken, setSpoken] = useState(0);
  const [captions, setCaptions] = useState(true);
  const [typed, setTyped] = useState("");
  const [speechError, setSpeechError] = useState("");
  const onSendRef = useRef(onSend);
  useEffect(() => { onSendRef.current = onSend; }, [onSend]);
  const supported =
    typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  // Listening is always user-initiated. During a task, onSend routes the transcript
  // into the existing steering queue rather than creating a second task.
  useEffect(() => {
    if (!supported || !listening) return;
    const w = window as unknown as Record<string, (new () => SR) | undefined>;
    const Ctor = w["SpeechRecognition"] ?? w["webkitSpeechRecognition"];
    if (!Ctor) return;
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    let acc = "";
    rec.onresult = (e) => {
      let tmp = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r) continue;
        if (r.isFinal) acc += r[0].transcript;
        else tmp += r[0].transcript;
      }
      setFinal(acc);
      setInterim(tmp);
    };
    rec.onend = () => {
      setListening(false);
      if (acc.trim()) onSendRef.current(acc.trim());
    };
    rec.onerror = (event) => {
      setSpeechError(event.error || "Speech recognition failed.");
      setListening(false);
    };
    try {
      rec.start();
    } catch {
      setSpeechError("Microphone could not start. Try again.");
      setListening(false);
    }
    return () => {
      try { rec.stop(); } catch { /* already stopped */ }
    };
  }, [supported, listening]);

  const words = reply.split(/(\s+)/);
  useEffect(() => {
    if (!reply) return setSpoken(0);
    const t = setInterval(() => setSpoken((s) => Math.min(words.length, s + 1)), 140);
    return () => clearInterval(t);
  }, [reply, words.length]);
  useEffect(() => {
    if (running || !reply || typeof speechSynthesis === "undefined") return;
    const u = new SpeechSynthesisUtterance(reply);
    speechSynthesis.speak(u);
    return () => speechSynthesis.cancel();
  }, [running, reply]);

  const state: OrbState = listening ? "listening" : running ? (reply ? "speaking" : orb) : "paused";
  const label = listening ? (running ? "Listening for steering" : "Listening") : running ? (reply ? "Speaking" : "Working · mic off") : "Mic off";

  return (
    <motion.div
      className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-background/70 backdrop-blur-xl"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-label="Voice mode"
    >
      <header className="flex w-full max-w-3xl items-center justify-between p-5">
        <IconButton label="Close voice mode" variant="glass" className="rounded-2xl" onClick={onClose}>
          <X className="size-5" aria-hidden />
        </IconButton>
        <p className="label-mono text-muted-foreground" aria-live="polite">{label}</p>
        <IconButton
          label={captions ? "Hide captions" : "Show captions"}
          variant="glass"
          className={cn("rounded-2xl font-mono text-xs", captions && "bg-foreground/5")}
          onClick={() => setCaptions((c) => !c)}
        >CC</IconButton>
      </header>

      <div className="relative mt-[6vh] grid size-[min(70vw,360px)] shrink-0 place-items-center">
        {listening && [0, 1.2, 2.4].map((d) => <span key={d} className="voice-ring" style={{ animationDelay: `${d}s` }} />)}
        <Orb size={220} state={state} />
      </div>

      <div className="mt-10 max-w-xl px-6 text-center text-2xl leading-snug tracking-tight sm:text-3xl" aria-live="polite">
        {captions && (reply ? (
          <>{words.slice(0, spoken).join("")}<span className="text-muted-foreground">{words.slice(spoken).join("")}</span></>
        ) : (
          <>{finalText}<span className="text-muted-foreground">{interim || (!finalText && (running ? "Add a steering instruction" : "Say what you need"))}</span></>
        ))}
      </div>

      {running && toolLabel && (
        <div className="glass mt-6 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm">
          <span className="size-1.5 rounded-full bg-foreground" /> {toolLabel}
        </div>
      )}

      <form
        className="glass mt-6 flex w-[min(90vw,520px)] rounded-full p-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) onSend(typed.trim());
          setTyped("");
        }}
      >
        <input
          aria-label={running ? "Steer the current task" : "Type a message"}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={running ? "Steer the current task…" : "Type a message…"}
          className="min-h-11 flex-1 bg-transparent px-4 text-sm outline-none"
        />
        <button type="submit" aria-label="Send instruction" disabled={!typed.trim()} className="grid size-11 place-items-center rounded-full bg-foreground text-background disabled:opacity-40">
          <Search className="size-4" aria-hidden />
        </button>
      </form>

      {speechError && <p role="status" className="mt-3 text-xs text-destructive">{speechError}</p>}
      {supported && <p className="mt-3 max-w-md px-6 text-center text-xs text-muted-foreground">Speech recognition may be processed by your browser or its speech service. Microphone listening starts only when you press the microphone button.</p>}

      <div className="mt-auto flex items-center gap-6 py-10">
        <IconButton
          label={listening ? "Stop listening" : "Start listening"}
          variant="glass"
          className="size-16"
          disabled={!supported}
          onClick={() => { setSpeechError(""); setListening((value) => !value); }}
        >
          {listening ? <MicOff className="size-5" aria-hidden /> : <Mic className="size-5" aria-hidden />}
        </IconButton>
        <IconButton label="End voice mode" variant="primary" className="size-20" onClick={onClose}>
          <X className="size-6" aria-hidden />
        </IconButton>
        <IconButton label="Search the web" variant="glass" className="size-16" onClick={() => onSend("Search the web for: " + (finalText || "latest news"))}>
          <Search className="size-5" aria-hidden />
        </IconButton>
      </div>
    </motion.div>
  );
}
