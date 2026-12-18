import { useEffect, useRef, useState } from "react";
import { PROVIDER_PRESETS, apiKeyName, listFreeOpenRouterModels, discoverLocalOllama, streamChat } from "@/lib/kernel/modelClient";
import { secrets, isDesktop, type EmbeddedStatus } from "@/lib/kernel/bridge";
import type { ProviderKind, Settings } from "@/lib/kernel/types";
import { cn } from "@/lib/utils";
import { KButton } from "./ui";
import { normalizeProviderSettings } from "@/lib/kernel/providerSettings";

const field =
  "min-h-11 w-full rounded-xl border border-input bg-background/70 px-3 text-sm outline-none focus-visible:border-foreground";

export function ProviderForm({ settings, onSave, submitLabel = "Save" }: { settings: Settings; onSave: (s: Partial<Settings>) => void | Promise<void>; submitLabel?: string }) {
  const initial = normalizeProviderSettings(settings);
  const [provider, setProvider] = useState<ProviderKind>(initial.provider);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl || PROVIDER_PRESETS[initial.provider].baseUrl);
  const [model, setModel] = useState(initial.model || PROVIDER_PRESETS[initial.provider].model);
  const [key, setKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [modelErr, setModelErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [embeddedStatus, setEmbeddedStatus] = useState<EmbeddedStatus | null>(null);
  useEffect(()=>{ if(provider==="embedded") void window.kernel?.embedded?.status().then(setEmbeddedStatus).catch(()=>setEmbeddedStatus(null)); }, [provider]);
  const installEmbedded = async () => {
    setBusy(true);setModelErr("");setFeedback("");
    try { const state=await window.kernel?.embedded?.install(); if(state){setEmbeddedStatus(state);setFeedback(state.downloaded?"Local files downloaded and verified. Test connection, then Save.":"Download cancelled.");} }
    catch(error){setModelErr((error as Error).message);} finally {setBusy(false);}
  };
  const [feedback, setFeedback] = useState("");
  const testController = useRef<AbortController | null>(null);
  const preset = PROVIDER_PRESETS[provider];

  useEffect(() => {
    let live = true;
    setHasKey(false);
    secrets.get(apiKeyName(provider)).then((k) => { if (live) setHasKey(!!k); }).catch(() => { if (live) setHasKey(false); });
    return () => { live = false; };
  }, [provider]);
  useEffect(() => () => testController.current?.abort(), []);

  const pick = (p: ProviderKind) => {
    setProvider(p);
    setBaseUrl(PROVIDER_PRESETS[p].baseUrl);
    setModel(PROVIDER_PRESETS[p].model);
    setModels([]);
    setModelErr("");
    setKey("");
    setFeedback("");
  };

  const testConnection = async (checkTools = false) => {
    setBusy(true);
    setFeedback("");
    setModelErr("");
    const ctrl = new AbortController();
    testController.current = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 180000);
    try {
      const result = await streamChat({
        settings: { ...settings, provider, baseUrl, model }, apiKey: key,
        signal: ctrl.signal, onToken: () => undefined,
        messages: [{ role: "user", content: checkTools ? "Call connection_check with no arguments. Do not perform any other action." : "Reply with the word CONNECTED. This is a plain text connection test." }],
        ...(checkTools?{tools:[{type:"function" as const,function:{name:"connection_check",description:"Verify tool calling without performing actions.",parameters:{type:"object",properties:{},additionalProperties:false}}}]}:{}),
      });
      if(checkTools){setFeedback(result.toolCalls.some(call=>call.function.name==="connection_check")?"Tool calling verified. No action was executed.":"Model replied but tool calling was not confirmed.");}
      else {if(!result.text.trim())throw Error("The model returned no answer to a text question.");setFeedback("Chat connected. The model returned a real text reply. Tool calling is not verified by this check.");}
    } catch (error) {
      setModelErr(ctrl.signal.aborted ? "Connection test timed out or was cancelled." : (error as Error).message);
    } finally { clearTimeout(timer); setBusy(false); testController.current = null; }
  };

  const loadModels = async () => {
    setModelErr("");setFeedback("");setBusy(true);
    try {
      if(provider==="ollama"){
        const discovered=await discoverLocalOllama(baseUrl,model);
        setBaseUrl(discovered.baseUrl);setModels(discovered.models);
        if(!discovered.models.length)throw Error("Ollama is running but there are no installed models.");
        if(!discovered.models.includes(model)) setModel(discovered.models.includes(PROVIDER_PRESETS.ollama.model)?PROVIDER_PRESETS.ollama.model:discovered.models[0]!);
        setFeedback("Found "+discovered.models.length+" installed model(s) at "+discovered.baseUrl+". Test, then save your choice.");
      } else {
        const m=await listFreeOpenRouterModels();setModels(m);
        if(m[0]&&!m.includes(model))setModel(m[0]);
      }
    } catch (error) {
      setModelErr((error as Error).message || "Couldn't reach your model provider.");
    } finally { setBusy(false); }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setModelErr("");
        try {
          if (key) await secrets.set(apiKeyName(provider), key);
          await onSave({ provider, baseUrl: baseUrl.trim(), model: model.trim() });
          setFeedback("Model saved.");
        } catch (error) { setModelErr((error as Error).message); }
        finally { setBusy(false); }
      }}
    >
      <fieldset>
        <legend className="label-mono text-muted-foreground">Provider</legend>
        <select aria-label="Model provider" disabled={busy} className={cn(field, "mt-2")} value={provider} onChange={e => pick(e.target.value as ProviderKind)}>
          <option value="ollama">{PROVIDER_PRESETS.ollama.label}</option>
          {isDesktop() && window.kernel?.embedded && <option value="embedded">{PROVIDER_PRESETS.embedded.label}</option>}
          <optgroup label="Other connections">
            {(Object.keys(PROVIDER_PRESETS) as ProviderKind[]).filter(p => p !== "opensource" && p !== "demo" && p !== "ollama" && p !== "embedded").map(p => <option key={p} value={p}>{PROVIDER_PRESETS[p].label}</option>)}
          </optgroup>
          <optgroup label="Preview only"><option value="demo">{PROVIDER_PRESETS.demo.label}</option></optgroup>
        </select>
        {provider !== "ollama" && <KButton className="mt-2" type="button" disabled={busy} onClick={() => pick("ollama")}>Use local Ollama</KButton>}
      </fieldset>

      {provider === "kernel" ? (
        <p className="text-sm text-muted-foreground">
          Uses Kernel Axiom's hosted connection. Test it below to check availability and tool calling.
        </p>
      ) : provider === "embedded" ? (
        <div className="space-y-3"><p className="text-sm text-muted-foreground">Qwen2.5-Coder 1.5B with llama.cpp (Windows x64 CPU). Optional ~1.12 GB download, no API key or account, no Ollama. Chat only: no images, camera, Screen Guide, browser or PC actions. Small model, so complex questions may be unreliable. Reuses the shared Substrate model files.</p>
        <KButton type="button" disabled={busy || !embeddedStatus?.supported} onClick={()=>void installEmbedded()}>{busy?"Working…":embeddedStatus?.downloaded?"Verify local model":"Download free model"}</KButton></div>
      ) : provider === "demo" ? (
        <p className="text-sm text-muted-foreground">
          Runs a simulated agent so you can see every step, approval and orb state. No key needed.
        </p>
      ) : (
        <>
          {provider === "ollama" && <p className="text-sm text-muted-foreground">Free local inference, with no API key or external request. Start Ollama, select Find models to check the standard port 11434 and alternate 11435, then test and save. In the Windows app the local connection uses a fixed loopback bridge without changing Ollama permissions. Models must already be installed. If the service is running but lists no models, start Ollama pointed at the existing OLLAMA_MODELS directory (see the README reconnect steps). If you use the web app, Ollama must permit that browser origin.</p>}
          {provider === "openrouterfree" && (
            <p className="text-sm text-muted-foreground">
              Google's Gemma and other free models through OpenRouter. Add your OpenRouter key, then use Find models to choose a model. Availability and rate limits vary; test tool calling before PC tasks.
            </p>
          )}
          {<><label className="block">
            <span className="label-mono text-muted-foreground">Base URL</span>
            <input className={cn(field, "mt-1.5 font-mono text-xs")} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
          </label>
          <label className="block">
            <span className="label-mono text-muted-foreground">Model</span>
            <div className="mt-1.5 flex gap-2">
              {models.length > 0 ? (
                <select className={cn(field, "font-mono text-xs")} value={model} onChange={(e) => setModel(e.target.value)}>
                  {models.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              ) : (
                <input className={cn(field, "font-mono text-xs")} value={model} onChange={(e) => setModel(e.target.value)} />
              )}
              {(provider === "ollama" || provider === "openrouterfree") && (
                <KButton type="button" className="shrink-0 rounded-xl" disabled={busy} onClick={loadModels}>
                  Find models
                </KButton>
              )}
            </div>
          </label></>}
          {preset.needsKey && (
            <label className="block">
              <span className="label-mono text-muted-foreground">API key {hasKey && "· saved"}</span>
              <input
                type="password"
                autoComplete="off"
                className={cn(field, "mt-1.5 font-mono text-xs")}
                placeholder={hasKey ? "Leave blank to keep the saved key" : "Paste your key"}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                {isDesktop()
                  ? "Encrypted with your system keychain."
                  : "In the browser, keys are kept in memory only and cleared when you close the tab."}
              </span>
            </label>
          )}
        </>
      )}
      {modelErr && <p role="alert" className="text-sm text-destructive">{modelErr}</p>}
      {feedback && <p role="status" className="text-sm text-muted-foreground">{feedback}</p>}
      <div className="flex justify-end gap-2">
        {provider !== "demo" && <KButton type="button" onClick={()=>void testConnection()} disabled={busy || (preset.needsKey && !hasKey && !key) || !model.trim()}>{busy ? "Connecting…" : "Test connection"}</KButton>}
        {provider !== "demo" && provider !== "embedded" && <KButton type="button" onClick={()=>void testConnection(true)} disabled={busy || (preset.needsKey && !hasKey && !key) || !model.trim()}>Test tools</KButton>}
        <KButton variant="primary" type="submit" disabled={busy || (provider === "embedded" && !embeddedStatus?.downloaded) || (provider !== "demo" && !model.trim()) || (preset.needsKey && !hasKey && !key)}>
          {submitLabel}
        </KButton>
      </div>
    </form>
  );
}

