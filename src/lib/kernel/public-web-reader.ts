/** Bounded read-only web reading in both edge and node runtimes.
 * No DNS-dependent caller-selected hosts: use exact, reviewed public origins.
 * Redirects are not followed. Extend this list only after reviewing the origin.
 */
const APPROVED_HOSTS = new Set([
  "en.wikipedia.org", "www.wikidata.org", "docs.python.org", "developer.mozilla.org",
  "nodejs.org", "react.dev", "www.typescriptlang.org", "www.w3.org",
  "www.rfc-editor.org", "github.com", "docs.github.com", "www.nasa.gov",
  "earthobservatory.nasa.gov", "www.who.int", "www.worldbank.org", "data.worldbank.org",
  "arxiv.org", "openlibrary.org", "www.openstreetmap.org",
]);
export const MAX_WEB_BYTES = 512 * 1024;
export function approvedPublicUrl(raw: unknown): URL | null {
  if(typeof raw!=="string"||raw.length>2048)return null;
  try {
    const url=new URL(raw);
    if(url.protocol!=="https:"||url.username||url.password||url.port||!APPROVED_HOSTS.has(url.hostname))return null;
    url.hash="";
    return url;
  }catch{return null}
}
async function boundedText(body:ReadableStream<Uint8Array>|null,max:number):Promise<string> {
  if(!body)return "";
  const reader=body.getReader(), decoder=new TextDecoder();
  let total=0,text="";
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>max)throw new Error("Response exceeds size limit.");
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  } finally { await reader.cancel().catch(()=>undefined); reader.releaseLock(); }
}
export async function readPublicPage(request:Request,transport:typeof fetch=fetch):Promise<Response> {
  let input:unknown;
  try{input=JSON.parse(await boundedText(request.body,4096));}
  catch{return Response.json({error:"Invalid or oversized request."},{status:400})}
  const raw=input&&typeof input==="object"&&"url" in input?input.url:undefined;
  const url=approvedPublicUrl(raw);
  if(!url)return Response.json({error:"This site is not available for direct reading. Axiom only reads approved public HTTPS sources."},{status:400});
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(12000)]);
  try {
    const res=await transport(url.href,{method:"GET",headers:{"User-Agent":"KernelAxiom/1.0","Accept":"text/html,text/plain"},redirect:"manual",credentials:"omit",signal});
    if(res.redirected||res.status>=300&&res.status<400){await res.body?.cancel();return Response.json({error:"The page redirects. Open the source yourself or provide its direct approved URL."},{status:502})}
    if(!res.ok){await res.body?.cancel();return Response.json({error:"The source could not be read (HTTP "+res.status+")."},{status:502})}
    if(res.url && approvedPublicUrl(res.url)?.href!==url.href){await res.body?.cancel();return Response.json({error:"Unexpected source URL."},{status:502})}
    const mime=(res.headers.get("Content-Type")??"").split(";")[0]?.trim().toLowerCase() ?? "";
    if(mime!=="text/html"&&mime!=="text/plain"){await res.body?.cancel();return Response.json({error:"Only HTML or plain-text public sources can be read."},{status:415})}
    const contentLength=res.headers.get("Content-Length");
    if(contentLength&&Number(contentLength)>MAX_WEB_BYTES){await res.body?.cancel();return Response.json({error:"The source is too large for Axiom's reader."},{status:413})}
    const rawText=await boundedText(res.body,MAX_WEB_BYTES);
    const title=mime==="text/html"?(/<title[^>]*>([^<]*)<\/title>/i.exec(rawText)?.[1]?.trim()??"").slice(0,500):"";
    const text=(mime==="text/html"?rawText.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," "):rawText).replace(/\s+/g," ").trim().slice(0,12000);
    return Response.json({status:res.status,url:url.href,title,text},{headers:{"Cache-Control":"no-store"}});
  }catch{return Response.json({error:signal.aborted?"Reading the source timed out or was canceled.":"The source could not be read within Axiom's limits."},{status:502})}
}
