import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Mic, MicOff, Send, Square, Volume2, X } from "lucide-react";
import type { OrbState } from "@/lib/kernel/types";
import { isVoiceStopCommand } from "@/lib/kernel/voice-command";
import { cn } from "@/lib/utils";
import { Orb } from "./Orb";
import { IconButton, KButton } from "./ui";

type SpeechResult = { isFinal: boolean; 0: { transcript: string; confidence?: number } };
type SR = {
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<SpeechResult> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start(): void; stop(): void; abort?(): void;
};
type Capture = { epoch: number; browser?: SR; native?: boolean; timer?: ReturnType<typeof setTimeout> };

export function VoiceMode({running,orb,toolLabel,reply,hasPending,onSend,onStop,onReviewApproval,onClose}:{
  running:boolean;orb:OrbState;toolLabel:string;reply:string;hasPending:boolean;onSend:(t:string)=>void;
  onStop:()=>void;onReviewApproval:()=>void;onClose:()=>void;
}){
  const [listening,setListening]=useState(false);
  const [typed,setTyped]=useState("");
  const [interim,setInterim]=useState("");
  const [captions,setCaptions]=useState(true);
  const [error,setError]=useState("");
  const [nativeSupported,setNativeSupported]=useState(false);
  const [source,setSource]=useState<"windows"|"browser">("windows");
  const [autoSend,setAutoSend]=useState(false);
  const [speaking,setSpeaking]=useState(false);
  const epoch=useRef(0);
  const capture=useRef<Capture|null>(null);
  const alive=useRef(true);
  const latest=useRef({running,hasPending,onSend,onStop,autoSend});
  latest.current={running,hasPending,onSend,onStop,autoSend};
  const w=typeof window==="undefined"?undefined:window as unknown as Record<string,(new()=>SR)|undefined>;
  const Ctor=w?.['SpeechRecognition'] ?? w?.['webkitSpeechRecognition'];
  useEffect(()=>{
    alive.current=true;
    let live=true;
    if(window.kernel?.voice)void window.kernel.voice.status().then(s=>{if(live){setNativeSupported(s.supported);if(!s.supported)setSource("browser");}}).catch(()=>{if(live)setNativeSupported(false);});
    else setSource("browser");
    return ()=>{live=false;alive.current=false;cancelCapture(false,true);if(typeof speechSynthesis!=="undefined")speechSynthesis.cancel();};
  },[]);
  const cancelCapture=(update=true,releaseWorker=false)=>{
    epoch.current++;
    const current=capture.current;capture.current=null;
    if(current?.timer)clearTimeout(current.timer);
    if(current?.browser){current.browser.onresult=null;current.browser.onend=null;current.browser.onerror=null;try{if(current.browser.abort)current.browser.abort();else current.browser.stop();}catch{}}
    if(current?.native||releaseWorker)void window.kernel?.voice?.cancel().catch(()=>undefined);
    if(update&&alive.current){setListening(false);setInterim("");}
  };
  const finish=(id:number,text:string,confidence:number)=>{
    if(!alive.current||epoch.current!==id||capture.current?.epoch!==id)return;
    if(capture.current.timer)clearTimeout(capture.current.timer);
    capture.current=null;setListening(false);setInterim("");
    const command=text.trim();
    if(!command){setError("No speech recognized. Try again or type your instruction.");return;}
    if(latest.current.running&&isVoiceStopCommand(command,confidence)){setTyped("");latest.current.onStop();return;}
    // Normal speech goes through a reviewable composer by default. Even in opt-in
    // auto-send mode, a pending permission can only be decided with its own UI.
    if(latest.current.autoSend&&!latest.current.hasPending&&confidence>=0.65){setTyped("");latest.current.onSend(command);}
    else setTyped(command);
  };
  const start=()=>{
    cancelCapture();setError("");setInterim("");
    if(typeof speechSynthesis!=="undefined")speechSynthesis.cancel();setSpeaking(false);
    const id=++epoch.current;
    capture.current={epoch:id};setListening(true);
    if(source==="windows"&&nativeSupported&&window.kernel?.voice){
      capture.current.native=true;
      void window.kernel.voice.recognize().then(result=>{
        if(!alive.current||epoch.current!==id)return;
        if(result.status==="recognized")finish(id,result.text,result.confidence);
        else {cancelCapture();if(result.status!=="cancelled")setError(result.status==="unavailable"?"Windows English speech recognition or microphone is unavailable. Choose browser speech if supported, or type.":result.status==="empty"?"No speech recognized. Try again.":"Local speech could not start or timed out. Try again.");}
      }).catch(()=>{if(epoch.current===id){cancelCapture();setError("Local microphone could not start. Check Windows microphone access.");}});
      return;
    }
    if(source!=="browser"||!Ctor){cancelCapture();setError("Speech recognition unavailable. Type your instruction.");return;}
    try{
      const rec=new Ctor();capture.current.browser=rec;rec.continuous=false;rec.interimResults=true;
      let confirmed="",confidence=0;
      rec.onresult=e=>{
        if(epoch.current!==id)return;
        let final="",partial="",score=1;
        for(let i=0;i<e.results.length;i++){const r=e.results[i];if(!r)continue;if(r.isFinal){final+=r[0].transcript;score=Math.min(score,r[0].confidence??0);}else partial+=r[0].transcript;}
        confirmed=final;confidence=score;setInterim(final+" "+partial);
      };
      rec.onend=()=>finish(id,confirmed,confidence);
      rec.onerror=e=>{if(epoch.current===id){cancelCapture();setError("Browser speech: "+(e.error||"recognition failed"));}};
      capture.current.timer=setTimeout(()=>{if(epoch.current===id){cancelCapture();setError("Listening timed out. Try again.");}},15000);
      rec.start();
    }catch{cancelCapture();setError("This browser could not start speech recognition.");}
  };
  const stopSpeech=()=>{if(typeof speechSynthesis!=="undefined")speechSynthesis.cancel();setSpeaking(false);};
  const speak=()=>{
    if(!reply||typeof speechSynthesis==="undefined")return;
    if(speaking){stopSpeech();return;}
    cancelCapture();const utterance=new SpeechSynthesisUtterance(reply.slice(0,4000));utterance.onend=()=>{if(alive.current)setSpeaking(false);};utterance.onerror=()=>{if(alive.current)setSpeaking(false);};
    // Prefer a local voice; do not silently transmit text to an online speech voice.
    const local=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith("en"))??speechSynthesis.getVoices().find(v=>v.localService);
    if(!local){setError("No local speech output voice available.");return;}
    utterance.voice=local;setSpeaking(true);speechSynthesis.speak(utterance);
  };
  const close=()=>{cancelCapture(true,true);stopSpeech();onClose();};
  const stopTask=()=>{cancelCapture(true,true);stopSpeech();onStop();};
  const state:OrbState=listening?"listening":speaking?"speaking":running?orb:"paused";
  const label=listening?"Listening · microphone on":speaking?"Reading reply":hasPending?"Approval required":running?"Working · microphone off":"Microphone off";
  return <motion.div className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-background/85 backdrop-blur-xl" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} role="dialog" aria-label="Voice mode">
    <header className="flex w-full max-w-3xl items-center justify-between p-5">
      <IconButton label="Close voice mode" variant="glass" className="rounded-2xl" onClick={close}><X className="size-5" aria-hidden/></IconButton>
      <p className="label-mono text-muted-foreground" aria-live="polite">{label}</p>
      <IconButton label={captions?"Hide captions":"Show captions"} variant="glass" className={cn("rounded-2xl font-mono text-xs",captions&&"bg-foreground/5")} onClick={()=>setCaptions(c=>!c)}>CC</IconButton>
    </header>
    <div className="relative mt-[4vh] grid size-[min(58vw,270px)] shrink-0 place-items-center">
      {listening&&[0,1.2,2.4].map(d=><span key={d} className="voice-ring" style={{animationDelay:`${d}s`}}/>)}
      <Orb size={200} state={state}/>
    </div>
    <div className="mt-5 max-h-44 max-w-xl overflow-y-auto px-6 text-center text-xl leading-snug tracking-tight" aria-live="polite">
      {captions&&(listening?(interim||"Listening for your instruction…"):(typed||reply||(running?"Add a steering instruction":"Say what you need")))}
    </div>
    {running&&toolLabel&&<div className="glass mt-4 rounded-full px-4 py-2 text-sm">{toolLabel}</div>}
    {hasPending&&<KButton className="mt-4" variant="primary" onClick={()=>{cancelCapture(true,true);stopSpeech();onReviewApproval();}}>Review required approval</KButton>}
    <form className="glass mt-5 flex w-[min(90vw,520px)] rounded-full p-1" onSubmit={e=>{e.preventDefault();if(!hasPending&&!listening&&typed.trim()){cancelCapture();onSend(typed.trim());setTyped("");}}}>
      <input aria-label={running?"Steer the current task":"Type a message"} value={typed} onChange={e=>setTyped(e.target.value)} placeholder={running?"Steer the current task…":"Review or type an instruction…"} className="min-h-11 flex-1 bg-transparent px-4 text-sm outline-none"/>
      <button type="submit" aria-label="Send instruction" disabled={!typed.trim()||listening||hasPending} className="grid size-11 place-items-center rounded-full bg-foreground text-background disabled:opacity-40"><Send className="size-4" aria-hidden/></button>
    </form>
    <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
      <label>Speech input <select aria-label="Speech input" disabled={listening} value={source} onChange={e=>{cancelCapture(true,true);setSource(e.target.value as "windows"|"browser");}} className="rounded-md border bg-background p-2">
        <option value="windows" disabled={!nativeSupported}>Windows local speech</option><option value="browser" disabled={!Ctor}>Browser speech service</option>
      </select></label>
      <label><input type="checkbox" checked={autoSend} onChange={e=>setAutoSend(e.target.checked)}/> Auto-send clear speech</label>
    </div>
    <p className="mt-2 max-w-md px-6 text-center text-xs text-muted-foreground">{source==="windows"?"Uses installed English Windows recognition locally. No cloud audio or recording saved.":"Browser speech may send audio to its speech service. Starts only when you press the microphone."} {running?'Say “stop task” or “stop axiom” to interrupt. Approvals cannot be granted by voice.':"Review the transcript before sending, or enable auto-send."}</p>
    {error&&<p role="alert" className="mt-3 max-w-md px-6 text-center text-xs text-destructive">{error}</p>}
    <div className="mt-auto flex items-center gap-5 py-7">
      <IconButton label={listening?"Cancel listening":"Start listening"} variant="glass" className="size-14" disabled={source==="windows"?!nativeSupported:!Ctor} onClick={()=>listening?cancelCapture():start()}>{listening?<MicOff className="size-5" aria-hidden/>:<Mic className="size-5" aria-hidden/>}</IconButton>
      {running&&<IconButton label="Stop task" variant="primary" className="size-14" onClick={stopTask}><Square className="size-5" aria-hidden/></IconButton>}
      <IconButton label={speaking?"Stop reading reply":"Read reply aloud"} variant="glass" className="size-14" disabled={!reply||running} onClick={speak}><Volume2 className="size-5" aria-hidden/></IconButton>
      <IconButton label="End voice mode" variant="glass" className="size-14" onClick={close}><X className="size-5" aria-hidden/></IconButton>
    </div>
  </motion.div>;
}
