// CI only: actual Windows local recognition of an in-memory synthetic spoken phrase.
const {spawnSync}=require("node:child_process");
const path=require("node:path");
const assert=require("node:assert/strict");
const start=Date.now();
const exe=path.join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
const r=spawnSync(exe,["-NoLogo","-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-File",path.resolve("release/win-unpacked/resources/app.asar.unpacked/dist-electron/voice-recognition.ps1"),"-SelfTest"],{encoding:"utf8",timeout:20000,windowsHide:true});
if(r.error)throw r.error;
assert.equal(r.status,0,r.stderr);
const result=JSON.parse(r.stdout.trim());
if(result.status==="unavailable"){console.log("Windows speech self-test UNAVAILABLE: runner lacks installed English recognizer/voice; physical microphone unverified.");}
else{assert.equal(result.status,"recognized",r.stderr||r.stdout);assert.match(result.text,/^stop task[.!]?$/i);console.log("PASS: actual Windows offline speech recognized a synthetic command; elapsed ms:",Date.now()-start,"confidence:",result.confidence);}
