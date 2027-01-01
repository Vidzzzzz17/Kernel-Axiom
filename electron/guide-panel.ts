export const guidePanel = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'">
<title>Axiom · Screen guide</title>
<style>
*{box-sizing:border-box}
body{margin:0;color:#242521;background:#faf9f6;font:14px "Segoe UI",sans-serif;padding:17px 18px}
header,.row{display:flex;gap:8px;align-items:center}
header{-webkit-app-region:drag;margin-bottom:12px}
strong{font-size:16px;letter-spacing:-.35px}
em{background:#e3efe7;color:#23694d;padding:4px 8px;border-radius:14px;font:600 11px "Segoe UI"}
button,input,select{font:inherit;-webkit-app-region:no-drag;padding:9px 10px;border-radius:10px;background:white;border:1px solid #dcdcd5;color:inherit;min-width:0}
button{cursor:pointer;font-weight:500}
button:hover{background:#efeee8}
button:disabled{opacity:.5;cursor:default}
#close{margin-left:auto;font-size:18px;background:transparent;border:0;padding:2px 6px}
p,small{font-size:12px;line-height:1.5;color:#61625b}
.row{margin-bottom:9px}
input,select{flex:1}
#find{background:#272822;color:white}
#status{min-height:20px;margin:10px 0 6px;color:#42564a}
#results{max-height:197px;overflow:auto;display:grid;gap:4px}
#results button{display:flex;align-items:center;gap:7px;text-align:left}
#results span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
#results button[aria-current=true]{border-color:#3b8e68;background:#edf7f0}
</style></head><body>
<header><strong>Screen guide</strong><em>Local · Read only</em><button id="close" aria-label="Close guide">×</button></header>
<p>Choose a visible window. Find reads its control labels on this PC. Highlighting rechecks them for up to eight seconds. No clicks or screenshots.</p>
<div class="row"><select id="apps" aria-label="Window to guide"></select><button id="refresh" aria-label="Refresh windows">Refresh</button></div>
<form id="form" class="row"><input id="query" aria-label="Find a control" placeholder="Where is the Save button?" maxlength="140" autocomplete="off">
<button type="button" id="voice" aria-label="Dictate search">Mic</button><button id="find">Find</button></form>
<p id="status" role="status">Select a window to begin.</p>
<div id="results"></div>
<script>
const api=window.kernelOverlay, el=id=>document.getElementById(id);
const apps=el('apps'), query=el('query'), statusLine=el('status'), results=el('results');
let version=0;
function clearResults(){
  version++; results.replaceChildren(); statusLine.textContent=''; api.guide('clear');
}
async function refresh(){
  clearResults(); const current=version;
  apps.replaceChildren(new Option('Choose a window',''));
  statusLine.textContent='Looking for open windows…';
  const rows=await api.guide('list');
  if(current!==version)return;
  rows.forEach((title,i)=>apps.add(new Option(title,String(i))));
  statusLine.textContent=rows.length?'Choose a window, then type or dictate a label.':'No windows found. Try Refresh.';
}
function failure(){statusLine.textContent='Keep the window visible and refresh the list to try again.'}
async function point(index,button){
  const current=++version;
  statusLine.textContent='Checking the control…';
  const ok=await api.guide('point',index);
  if(current!==version)return;
  for(const b of results.children)b.removeAttribute('aria-current');
  if(ok)button.setAttribute('aria-current','true');
  statusLine.textContent=ok?'Highlighted. You can click the control yourself.':'The target moved or is covered. Find it again.';
}
el('form').onsubmit=async e=>{
  e.preventDefault();clearResults();
  if(!apps.value||!query.value.trim()){statusLine.textContent='Choose a window and enter a control name.';return}
  const current=version;
  statusLine.textContent='Reading visible controls…';
  try{
    const rows=await api.guide('find',{index:Number(apps.value),query:query.value.trim()});
    if(current!==version)return;
    rows.forEach(({name,kind},i)=>{
      const b=document.createElement('button'),s=document.createElement('span'),t=document.createElement('small');
      s.textContent=name;t.textContent=kind;b.append(s,t);b.title=name;b.onclick=()=>point(i,b).catch(failure);results.append(b);
    });
    if(!rows.length)statusLine.textContent='No visible match. Try a shorter label or move this panel.';
    else if(rows.length===1)await point(0,results.firstElementChild);
    else statusLine.textContent='Select a match to highlight it.';
  }catch{if(current===version)failure()}
};
api.onProgress(value=>{if(value==='clear'){for(const b of results.children)b.removeAttribute('aria-current');statusLine.textContent='Highlight cleared. Select a result to check again.'}});
el('voice').onclick=async()=>{
  clearResults();const current=version;
  el('voice').disabled=true;statusLine.textContent='Listening on this PC…';
  try{
    const text=await api.dictate();
    if(current!==version)return;
    if(text && text.length<=140){query.value=text;statusLine.textContent='Review the words, then choose Find.'}
    else statusLine.textContent='No short phrase recognized. Type a label instead.';
  }catch{statusLine.textContent='Speech unavailable. Type a label instead.'}
  finally{el('voice').disabled=false}
};
apps.onchange=clearResults;query.oninput=clearResults;
el('refresh').onclick=()=>refresh().catch(failure);
el('close').onclick=()=>api.guide('close');
document.onkeydown=e=>{if(e.key==='Escape')api.guide('close')};
refresh().catch(failure);
</script></body></html>`;
