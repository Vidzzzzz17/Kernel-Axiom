import { ArrowDownToLine, ArrowRight, ArrowUpRight, Check, ChevronRight, CircleHelp, Command, FileText, Folder, Github, Globe, History, KeyRound, LockKeyhole, Mail, Mic, Monitor, MousePointer2, Search, Settings, ShieldCheck, Square, Terminal, X } from "lucide-react";
import type { ReactNode } from "react";

function Lights(){return <span className="ax-lights"><i/><i/><i/></span>}
function SceneWindow({title,children,side=false}:{title:string;children:ReactNode;side?:boolean}){return <div className={"ax-scene-window"+(side?" ax-scene-sidewindow":"")}><div className="ax-scene-chrome"><Lights/><span>{title}</span><Square size={9}/></div>{children}</div>}
function Cursor(){return <span className="ax-scene-cursor" aria-hidden="true"><MousePointer2 size={22} fill="#13202e" strokeWidth={1.5}/></span>}
function Paper({rows=3}:{rows?:number}){return <div className="ax-lines" aria-hidden="true">{Array.from({length:rows},(_,i)=><i key={i} style={{width:[92,83,100,67,78][i%5]+"%"}}/>)}</div>}
export function Scene({type="agent",title=""}:{type?:string;title?:string}){
 let scene:ReactNode;
 switch(type){
 case "computer":
 case "browser":
  scene=<><SceneWindow title="Project notes"><div className="ax-scene-workspace"><aside><img src="/axiom-logo.svg" width="18" height="18" alt=""/><span><Folder size={11}/> Projects</span><span><FileText size={11}/> Notes</span><span className="on"><History size={11}/> Recent</span></aside><div><div className="ax-scene-crumb">Workspace <ChevronRight size={10}/> Project plan</div><strong>Project milestones</strong><Paper rows={2}/><div className="ax-scene-selection"><FileText size={12}/> Acceptance checklist <span>Open</span></div><Paper rows={2}/></div></div></SceneWindow><div className="ax-scene-float ax-control-float"><img src="/axiom-logo.svg" width="18" height="18" alt=""/><div><b>Inspect window</b><small>Permission required</small></div><span className="ax-micro-pill">Review</span></div><Cursor/></>;break;
 case "research":
  scene=<SceneWindow title="Research workspace"><div className="ax-scene-search"><Search size={12}/> local inference runtimes <X size={11}/></div><div className="ax-source-results">{[["Model runtime overview","Architecture notes"],["Hardware requirements","Memory and CPU"],["Release documentation","Verified source"]].map(([t,d],i)=><div key={t}><span className={"ax-source-icon source-"+i}><Globe size={12}/></span><div><strong>{t}</strong><small>{d}</small></div><Check size={12}/></div>)}</div></SceneWindow>;break;
 case "communication":
  scene=<><SceneWindow title="Draft composer"><div className="ax-mail-ui"><div><Mail size={13}/> Draft · not sent</div><p>Subject: Project update</p><div><strong>Hi team,</strong><Paper rows={4}/></div><div className="ax-scene-actions"><span className="ax-micro-pill">Review draft</span><span>Copy</span></div></div></SceneWindow><div className="ax-draft-float"><img src="/axiom-logo.svg" width="20" height="20" alt=""/> Draft ready <Check size={13}/></div><Cursor/></>;break;
 case "document":
  scene=<SceneWindow title="Project checklist"><div className="ax-sheet-toolbar"><FileText size={12}/><span>Review table</span><span>·</span><span>Example</span></div><table className="ax-sheet"><thead><tr>{["","A","B","C"].map((x,i)=><th key={i}>{x}</th>)}</tr></thead><tbody>{[["1","Task","Owner","State"],["2","Research","Team","Review"],["3","Write","Team","Draft"],["4","Test","Team","Pending"],["5","Ship","Team","Pending"]].map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j} className={i===2&&j===3?"ax-cell-select":""}>{v}</td>)}</tr>)}</tbody></table></SceneWindow>;break;
 case "memory":
  scene=<><SceneWindow title="Context library"><div className="ax-memory-list"><div className="ax-scene-search"><Search size={12}/> Search saved notes</div>{[["Project brief","Workspace note"],["Model preferences","Saved locally"],["Acceptance checklist","Task context"]].map(([t,d],i)=><div key={t} className="ax-memory-row"><span className={"ax-note-icon note-"+i}><FileText size={15}/></span><div><strong>{t}</strong><small>{d}</small></div><ChevronRight size={12}/></div>)}</div></SceneWindow><div className="ax-memory-tag"><LockKeyhole size={12}/> On-device notes</div></>;break;
 case "security":
  scene=<><SceneWindow title="Provider settings"><div className="ax-key-ui"><div><KeyRound size={17}/><b>Provider credentials</b></div><label>API key</label><p><span>••••••••••••••••</span><LockKeyhole size={14}/></p><small><ShieldCheck size={12}/> OS storage when supported</small></div></SceneWindow><div className="ax-lock-float"><ShieldCheck size={27} strokeWidth={1.5}/><span>Separate from chat</span></div></>;break;
 case "approval":
  scene=<><SceneWindow title="Desktop action review"><div className="ax-approve-ui"><div className="ax-approval-icon"><ShieldCheck size={25}/></div><h4>Approval required</h4><p>Click the selected control in Project notes.</p><div><span className="ax-micro-pill">Approve once</span><span className="ax-micro-outline">Deny</span></div></div></SceneWindow><div className="ax-permission-float"><Square size={12} fill="#de5353" color="#de5353"/> Stop session</div><Cursor/></>;break;
 case "history":
  scene=<SceneWindow title="Task activity"><div className="ax-audit-ui"><div className="ax-audit-header"><span>Action</span><span>Evidence</span></div>{[["Inspect window","Observed"],["Read control","Observed"],["Click action","Approved"],["Verify view","Checked"]].map(([t,d])=><div key={t}><span><History size={11}/>{t}</span><small>{d}</small><Check size={12}/></div>)}</div></SceneWindow>;break;
 case "code":
 case "local":
  scene=<><SceneWindow title="Local model session"><div className="ax-code-ui"><div><Terminal size={13}/> <span>Qwen · local text</span><span className="ax-online"><i/> local</span></div><pre><span>const</span> input = [2, 4, 6];<br/><span>const</span> total = input.reduce(<br/>  (sum, n) =&gt; sum + n, 0<br/>);<br/><em>// Review the explanation.</em></pre><div className="ax-code-footer"><Command size={12}/> No Ollama setup</div></div></SceneWindow><div className="ax-code-float"><img src="/axiom-logo.svg" width="23" height="23" alt=""/> Text inference</div></>;break;
 case "voice":
  scene=<div className="ax-voice-ui"><div className="ax-voice-pill"><div className="ax-voice-mic"><Mic size={23}/></div><div className="ax-wave" aria-hidden="true">{[9,15,24,13,31,36,19,32,14,24,12,9,18,8].map((h,i)=><i key={i} style={{height:h,animationDelay:(i%4)*.11+"s"}}/>)}</div><span className="ax-voice-stop"><Square size={12}/></span></div><div className="ax-voice-draft"><img src="/axiom-logo.svg" width="21" height="21" alt=""/><p>Open my project notes</p><span className="ax-micro-pill">Review</span></div><small>Illustrative voice input</small></div>;break;
 case "metrics":
  scene=<SceneWindow title="Release checks"><div className="ax-verify-ui"><div><strong>244</strong><div><b>Checks passed</b><small>Windows RC1 CI</small></div></div><div className="ax-verify-bar"><i/></div><div className="ax-verify-rows"><span><Check size={14}/> Installed</span><span><Check size={14}/> Native control</span><span><Check size={14}/> Uninstalled</span></div></div></SceneWindow>;break;
 case "download":
  scene=<div className="ax-download-scene"><div className="ax-file-art"><FileText size={49} strokeWidth={1.2}/><div><ArrowDownToLine size={22}/></div></div><span>KernelAxiom-Setup-x64.exe</span><small>148.5 MB · unsigned RC</small></div>;break;
 case "install":
  scene=<><SceneWindow title="Windows setup"><div className="ax-install-ui"><ShieldCheck size={34} color="#258cc9"/><strong>Review the installer</strong><p>Check the issuer, signature and SHA-256.</p><div><span className="ax-micro-outline">Cancel</span><span className="ax-micro-pill">Review</span></div></div></SceneWindow><Cursor/></>;break;
 case "start":
  scene=<div className="ax-launch-scene"><div className="ax-launch-icon"><img src="/axiom-logo.svg" width="58" height="58" alt=""/></div><strong>Axiom</strong><span>Ask a question or start a task.</span><span className="ax-micro-pill">Open workspace <ArrowUpRight size={10}/></span></div>;break;
 case "tools":
  scene=<div className="ax-tools-scene"><div><Monitor/><span>Computer</span></div><div><Folder/><span>Files</span></div><div><FileText/><span>Notes</span></div><div><Mic/><span>Voice</span></div><div><Terminal/><span>Code</span></div><div><Search/><span>Search</span></div><div className="ax-tool-center"><img src="/axiom-logo.svg" width="44" height="44" alt=""/></div></div>;break;
 default:
  scene=<SceneWindow title="Axiom · Task plan"><div className="ax-plan-ui"><div><img src="/axiom-logo.svg" width="20" height="20" alt=""/> I'll work through the steps.</div>{[["1","Prepare the plan"],["2","Inspect the context"],["3","Request approval"],["4","Verify the result"]].map(([n,t],i)=><div className="ax-plan-step" key={t}><span>{i<2?<Check size={13}/>:n}</span>{t}{i===2&&<small>Review</small>}</div>)}</div></SceneWindow>;break;
 }
 return <div className={"ax-rich-scene ax-rich-"+type} aria-label={title||"Illustrative "+type+" diagram"}><div className="ax-scene-glow"/>{scene}</div>;
}