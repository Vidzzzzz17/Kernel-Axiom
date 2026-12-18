// Real packaged renderer + native proxy, synthetic Ollama server (no model download).
const { _electron: electron } = require('../.smoke-tools/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const model='qwen3.5:2b-q4_K_M';
const received=[];
const server=http.createServer(async(req,res)=>{
 if(req.method==='GET'&&req.url==='/api/tags'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({models:[{name:model}]}));return;}
 if(req.method==='POST'&&req.url==='/v1/chat/completions'){
   let input=''; for await(const c of req)input+=c;
   const payload=JSON.parse(input);received.push({payload,headers:req.headers});
   res.writeHead(200,{'Content-Type':'text/event-stream'});
   const text=payload.messages.at(-1).content.includes('17+25')?'42':'CONNECTED';
   // Keep the socket open after the protocol terminator. The renderer must finish without waiting for EOF.
   res.write('data: '+JSON.stringify({choices:[{delta:{content:text}}]})+'\n\n');
   res.write(text==='42'?'data: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\n':'data: [DONE]\n\n');return;
 }
 res.writeHead(404).end();
});
(async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'axiom-chat-smoke-'));
 let app;
 try {
  await new Promise((resolve,reject)=>server.once('error',reject).listen(11435,'127.0.0.1',resolve));
  app=await electron.launch({executablePath:process.env.AXIOM_SMOKE_EXE ? path.resolve(process.env.AXIOM_SMOKE_EXE) : path.resolve('release/win-unpacked/Kernel Axiom.exe'),args:['--user-data-dir='+profile],env:{...process.env,APPDATA:profile},timeout:60000});
  const page=await app.firstWindow(); page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.getByRole('button',{name:'Get started',exact:true}).click();
  if(await page.getByRole('combobox',{name:'Model provider'}).inputValue()!=='ollama')throw Error('Default provider is not local');
  await page.getByRole('button',{name:'Find models'}).click();
  await page.getByText('Found 1 installed model(s)',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Test connection',exact:true}).click();
  await page.getByText('Chat connected. The model returned a real text reply.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByRole('heading',{name:'What should we work on?'}).waitFor();
  if(await page.getByRole('combobox',{name:'Conversation mode'}).inputValue()!=='chat')throw Error('Not in plain chat mode');
  await page.getByRole('textbox',{name:'Message',exact:true}).fill('What is 17+25?');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.getByText('42',{exact:true}).waitFor();
  const sent=received.at(-1);
  if(sent.payload.model!==model||sent.payload.tools!==undefined||sent.headers.authorization||sent.headers.origin)throw Error('Wrong model, tools or credentials in plain chat');
  await page.getByRole('button',{name:'Copy reply',exact:true}).waitFor();
  if(errors.length)throw Error('Renderer errors: '+errors.join('; '));
  console.log('PASS: packaged native discovery, test reply, plain Chat model response, no tools/cookies, saved reply, and both DONE and terminal stop with no transport EOF. Synthetic Ollama server only.');
 }finally{if(app)await app.close();server.close();server.closeAllConnections();}
})().catch(e=>{console.error(e);process.exitCode=1;});
