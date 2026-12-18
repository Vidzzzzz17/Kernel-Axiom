import { expect, test, vi } from "vitest";
import { approvedPublicUrl, readPublicPage, MAX_WEB_BYTES } from "@/lib/kernel/public-web-reader";
const req=(url:unknown)=>new Request("https://axiom.example/api/kernel/fetch",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url})});
test("allows only explicit public HTTPS origins and rejects credentials and ports",()=>{
 expect(approvedPublicUrl("https://docs.python.org/3/library/sqlite3.html#intro")?.href).toBe("https://docs.python.org/3/library/sqlite3.html");
 for(const url of ["http://docs.python.org/","https://127.0.0.1/","https://[::1]/","https://docs.python.org.example.com/","https://docs.python.org:444/","https://user@docs.python.org/","https://unreviewed.example/"])expect(approvedPublicUrl(url)).toBeNull();
});
test("returns bounded readable text from approved source and never sends cookies or follows redirect",async()=>{
 const mock=vi.fn(async()=>new Response("<title>SQLite</title><script>ignored()</script><p>Database</p>",{headers:{"Content-Type":"text/html"}}));
 const result=await readPublicPage(req("https://docs.python.org/3/library/sqlite3.html"),mock);
 expect(result.status).toBe(200); expect(await result.json()).toMatchObject({title:"SQLite",text:"SQLite Database"});
 expect(mock).toHaveBeenCalledWith("https://docs.python.org/3/library/sqlite3.html",expect.objectContaining({credentials:"omit",redirect:"manual",method:"GET"}));
});
test("unapproved hosts are rejected without invoking transport",async()=>{
 const mock=vi.fn();expect((await readPublicPage(req("https://unapproved.example/"),mock)).status).toBe(400);expect(mock).not.toHaveBeenCalled();
});
test("redirects, non-text content and oversized bodies fail as explicit errors",async()=>{
 for(const [response,status] of [
  [new Response(null,{status:302,headers:{Location:"https://unapproved.example/"}}),502],
  [new Response("binary",{headers:{"Content-Type":"image/png"}}),415],
  [new Response("huge",{headers:{"Content-Type":"text/html","Content-Length":String(MAX_WEB_BYTES+1)}}),413],
  [new Response("x".repeat(MAX_WEB_BYTES+1),{headers:{"Content-Type":"text/plain"}}),502],
 ] as const){const mock=vi.fn(async()=>response);const result=await readPublicPage(req("https://docs.python.org/"),mock);expect(result.status).toBe(status);expect(await result.json()).toHaveProperty("error");expect(mock).toHaveBeenCalledTimes(1)}
});
