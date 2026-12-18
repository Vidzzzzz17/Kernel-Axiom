import {test} from "node:test";
import assert from "node:assert/strict";
import {cloudHandler} from "../src/lib/server/cloud.server.ts";
const origin="https://axiom.example", env={SUPABASE_URL:"https://auth.example",SUPABASE_PUBLISHABLE_KEY:"test",AXIOM_OAUTH_ORIGIN:origin,AXIOM_OAUTH_PROVIDERS:"google,github"};
const req=(path:string,init?:RequestInit)=>new Request(origin+"/api/cloud/session/oauth/"+path,init);
const start=(provider:string,from=origin)=>req("start",{method:"POST",headers:{Origin:from,"Content-Type":"application/json"},body:JSON.stringify({provider})});
test("OAuth disabled by default and rejects cross-origin and unknown provider",async()=>{
 assert.deepEqual(await(await cloudHandler(req("providers"),{})).json(),{providers:[]});
 assert.equal((await cloudHandler(start("google","https://evil.example"),env)).status,403);
 assert.equal((await cloudHandler(start("evil"),env)).status,400);
});
test("PKCE bound to secure cookie, exchanges code and validates account",async()=>{
 const first=await cloudHandler(start("google"),env);assert.equal(first.status,200);
 const header=first.headers.get("set-cookie")!;assert.match(header,/HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=600/);
 const cookie=header.split(";")[0],verifier=cookie.split("=")[1];
 const target=new URL((await first.json()).url);
 assert.equal(target.origin,"https://auth.example");assert.equal(target.searchParams.get("provider"),"google");assert.equal(target.searchParams.get("redirect_to"),origin+"/api/cloud/session/oauth/callback");
 const expected=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))).toString("base64url");
 assert.equal(target.searchParams.get("code_challenge"),expected);
 const uid="11111111-1111-4111-8111-111111111111";
 const calls:string[]=[];
 const mock=(async(input,init)=>{calls.push(String(input));if(String(input).includes("/token?")){assert.deepEqual(JSON.parse(String(init?.body)),{auth_code:"test-code",code_verifier:verifier});return Response.json({access_token:"test-token",user:{id:uid},expires_in:300})}return Response.json({id:uid})}) as typeof fetch;
 const callback=await cloudHandler(req("callback?code=test-code",{headers:{cookie}}),env,mock);
 assert.equal(callback.status,303);assert.equal(callback.headers.get("location"),origin+"/?cloud_signin=success");assert.match(callback.headers.get("set-cookie")!,/kernel_session=test-token/);assert.match(callback.headers.get("set-cookie")!,/__Host-kernel_oauth=;/);assert.equal(calls.length,2);
 const rejected=await cloudHandler(req("callback?code=test-code"),env,mock);assert.equal(rejected.headers.get("location"),origin+"/?cloud_signin=failed");assert.equal(calls.length,2);assert.doesNotMatch(rejected.headers.get("set-cookie")!,/kernel_session=/);
});
