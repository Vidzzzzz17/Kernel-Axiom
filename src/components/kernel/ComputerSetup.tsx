import { useEffect, useRef, useState } from "react";
import { ChevronDown, FolderOpen, Monitor, X, MessageCircle } from "lucide-react";
import type { Settings } from "@/lib/kernel/types";
import { getSettings, saveSettings } from "@/lib/kernel/db";
import { checkConnection } from "@/lib/kernel/connectionCheck";
import { PROVIDER_PRESETS } from "@/lib/kernel/modelClient";
import { ProviderForm } from "./ProviderForm";
import { IconButton, KButton } from "./ui";

export function ComputerSetup({
  settings,
  onClose,
  onStatus,
  mode,
}: {
  settings: Settings;
  onClose: () => void;
  onStatus: (enabled: boolean) => void;
  mode: "chat" | "pc";
}) {
  const pc = mode === "pc";
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<AbortController | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const desktop = typeof window !== "undefined" && !!window.kernel?.computer;
  const blocked = settings.provider === "demo" || settings.provider === "embedded";
  const [local, setLocal] = useState<{ downloaded: boolean } | null>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    let live = true;
    if (!pc)
      void window.kernel?.embedded
        ?.status()
        .then((s) => {
          if (live && s.supported) setLocal(s);
        })
        .catch(() => undefined);
    if (pc) {
      void window.kernel?.computer
        ?.status()
        .then((s) => {
          if (live) {
            setSupported(s.supported);
            setEnabled(s.enabled);
            onStatus(s.enabled);
          }
        })
        .catch(() => {
          if (live) setError("Could not check PC access. Reopen this panel to retry.");
        });
      void window.kernel?.workspace
        ?.root()
        .then((root) => {
          if (live) setFolder(root);
        })
        .catch(() => undefined);
    }
    const unsubscribe = window.kernel?.computer?.onStopped(() => {
      setEnabled(false);
      onStatus(false);
      setNotice("");
      if (pc) current.current?.abort();
    });
    return () => {
      live = false;
      unsubscribe?.();
      current.current?.abort();
    };
  }, [pc, onStatus]);

  function close() {
    current.current?.abort();
    onClose();
  }

  async function connect(target: Settings, save = false) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    setNotice("");
    setError("");
    let stage = "check";
    try {
      if (save && target.provider === "embedded" && !local?.downloaded) {
        setBusy("Preparing local chat…");
        stage = "download";
        const status = await window.kernel?.embedded?.install();
        if (signal.aborted) return;
        if (!status?.downloaded) {
          setNotice("Download cancelled. Your connection is unchanged.");
          return;
        }
        setLocal(status);
      }
      stage = "check";
      setBusy(pc ? "Checking computer support…" : "Checking chat…");
      timeout = setTimeout(
        () => controller.abort(),
        target.provider === "embedded" ? 180000 : 30000,
      );
      await checkConnection(target, pc, signal);
      clearTimeout(timeout);
      const live = await getSettings();
      if (signal.aborted) return;
      if (
        live.provider !== settings.provider ||
        live.model !== settings.model ||
        live.baseUrl !== settings.baseUrl
      ) {
        setError("Your model changed. Try again with the new connection.");
        return;
      }
      if (pc && !save) {
        stage = "permission";
        setBusy("Waiting for Windows…");
        const status = await window.kernel!.computer!.enable();
        if (signal.aborted) {
          if (status.enabled) await window.kernel!.computer!.stop();
          return;
        }
        setEnabled(status.enabled);
        onStatus(status.enabled);
        if (status.enabled) onClose();
        else setNotice("PC access is still off. You can keep chatting.");
      } else {
        if (save) {
          stage = "save";
          await saveSettings({
            provider: target.provider,
            model: target.model,
            baseUrl: target.baseUrl,
            onboarded: true,
          });
        }
        setNotice(
          pc ? "Free online chat supports tools. PC access is still off." :
            save ? "Connected. Your new chat model is ready." : "Connected. Your model replied.",
        );
      }
    } catch {
      setError(
        signal.aborted
          ? "The check stopped. Try again when you’re ready."
          : stage === "permission"
            ? "Windows could not enable control. Check permissions and try again."
            : stage === "download"
              ? "The download failed. Check disk space and your connection."
              : stage === "save"
                ? "The model replied but the setting could not be saved."
                : pc
                  ? "This model could not confirm computer actions. PC access stays off. Check your connection or choose another model."
                  : "No reply. Check your connection or choose another model below.",
      );
    } finally {
      clearTimeout(timeout);
      current.current = null;
      setBusy("");
    }
  }
  async function stop() {
    setError("");
    try {
      const status = await window.kernel!.computer!.stop();
      setEnabled(status.enabled);
      onStatus(status.enabled);
    } catch {
      setError("Could not stop PC access. Press Ctrl + Alt + Esc.");
    }
  }
  const model =
    settings.provider === "opensource"
      ? "Free online chat"
      : settings.provider === "embedded"
        ? "Local text"
        : settings.provider === "demo"
          ? "Demo"
          : settings.model;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="pc-setup-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/25"
    >
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-background px-5 pt-4 pb-3">
        {pc ? <Monitor className="size-5" /> : <MessageCircle className="size-5" />}
        <h2 id="pc-setup-title" className="flex-1 text-xl">
          {pc ? "PC control" : "Chat connection"}
        </h2>
        <IconButton label="Close setup" onClick={close}>
          <X className="size-4" />
        </IconButton>
      </header>
      <div className="space-y-4 px-5 pb-5">
        {pc && !desktop ? (
          <p className="text-sm">
            PC control needs the Windows app. You can still ask for step-by-step instructions here.
          </p>
        ) : (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate font-medium">{model}</span>
              {pc && (
                <span className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs">
                  {enabled ? "On" : supported === null ? "Checking…" : "Off"}
                </span>
              )}
            </div>
            {pc ? (
              <>
                <p className="text-sm leading-6 text-muted-foreground">
                  Axiom asks before it reads app text, clicks or types. Approved content goes to
                  your model. Screenshots need separate approval. Keep sensitive information out of
                  view.
                </p>
                {enabled ? (
                  <KButton variant="primary" className="w-full" onClick={stop}>
                    Disable PC control
                  </KButton>
                ) : supported === false ? (
                  <p className="text-sm">Requires Windows.</p>
                ) : (
                  <>
                    {blocked ? (
                      <div className="space-y-2">
                        <p className="text-sm">This model only supports chat. PC control needs a model that can use tools.</p>
                        <p className="text-xs leading-5 text-muted-foreground">
                          Send a tool check to Pollinations without your files or chat. If it passes,
                          future messages and conversation history will use this online service.
                          PC access stays off until you enable it.
                        </p>
                        <KButton className="w-full" disabled={!!busy || !supported || advanced}
                          onClick={() => void connect({
                            ...settings, provider: "opensource",
                            model: PROVIDER_PRESETS.opensource.model,
                            baseUrl: PROVIDER_PRESETS.opensource.baseUrl,
                          }, true)}>
                          {busy || "Test and switch to free online chat"}
                        </KButton>
                      </div>
                    ) : (
                      <p className="text-xs leading-5 text-muted-foreground">
                        First we send a short tool check without your files or chat. If it passes,
                        Windows asks for permission.
                      </p>
                    )}
                    <KButton
                      className="w-full"
                      variant="primary"
                      disabled={!!busy || blocked || !supported || advanced}
                      onClick={() => void connect(settings)}
                    >
                      {(!blocked && busy) || "Check and enable PC control"}
                    </KButton>
                  </>
                )}
                <p className="text-xs leading-5 text-muted-foreground">
                  Access ends on reload or quit. Press <kbd>Ctrl + Alt + Esc</kbd> to stop.
                </p>
              </>
            ) : (
              <>
                <p className="text-sm leading-6 text-muted-foreground">
                  Test with a short question. Your chats, notes and files stay out of the test.
                  Changing models applies to future messages, including their conversation history.
                </p>
                {settings.provider !== "demo" && (
                  <KButton
                    className="w-full"
                    variant="primary"
                    disabled={!!busy || advanced}
                    onClick={() => void connect(settings)}
                  >
                    {busy || "Test chat"}
                  </KButton>
                )}
                {settings.provider !== "opensource" && (
                  <KButton
                    className="w-full text-sm"
                    disabled={!!busy || advanced}
                    onClick={() =>
                      void connect(
                        {
                          ...settings,
                          provider: "opensource",
                          model: PROVIDER_PRESETS.opensource.model,
                          baseUrl: PROVIDER_PRESETS.opensource.baseUrl,
                        },
                        true,
                      )
                    }
                  >
                    Try free online chat · Pollinations
                  </KButton>
                )}
                {local && settings.provider !== "embedded" && (
                  <div className="space-y-2 rounded-2xl bg-secondary/60 p-3">
                    <p className="text-sm font-medium">Chat on this PC</p>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {local.downloaded ? "Model files found." : "One-time 1.12 GB download."} No
                      key or Ollama. Text only, without PC control.
                    </p>
                    <KButton
                      className="w-full"
                      disabled={!!busy || advanced}
                      onClick={() =>
                        void connect(
                          {
                            ...settings,
                            provider: "embedded",
                            model: PROVIDER_PRESETS.embedded.model,
                            baseUrl: PROVIDER_PRESETS.embedded.baseUrl,
                          },
                          true,
                        )
                      }
                    >
                      {local.downloaded ? "Use local chat" : "Download and use local chat"}
                    </KButton>
                  </div>
                )}
              </>
            )}
          </section>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
        {pc && desktop && (
          <details className="border-t pt-3">
            <summary className="cursor-pointer text-sm">
              <FolderOpen className="mr-2 inline size-4" />
              Files and commands · Optional
            </summary>
            <p className="my-3 break-all text-xs leading-5 text-muted-foreground">
              {folder ?? "Choose a folder only for file tasks."} Approved commands use an isolated
              workspace when available.
            </p>
            <KButton
              onClick={async () => {
                try {
                  const dir = await window.kernel?.workspace?.choose();
                  if (dir) setFolder(dir);
                } catch {
                  setError("Could not open that folder.");
                }
              }}
            >
              Choose folder
            </KButton>
          </details>
        )}
        {(!pc || desktop) && !enabled && (
          <div className="border-t pt-2">
            <button
              type="button"
              disabled={!!busy}
              aria-expanded={advanced}
              className="flex min-h-11 w-full items-center justify-between text-sm"
              onClick={() => {
                setAdvanced(!advanced);
                setError("");
                setNotice("");
              }}
            >
              Other models
              <ChevronDown className={advanced ? "size-4 rotate-180" : "size-4"} />
            </button>
            {advanced && (
              <ProviderForm
                settings={settings}
                onSave={async (patch) => {
                  try {
                    await saveSettings({ ...patch, onboarded: true });
                  } catch {
                    setError("Could not save the model. Check your device storage.");
                    return;
                  }
                  setError("");
                  setNotice("Model saved.");
                  setAdvanced(false);
                }}
              />
            )}
          </div>
        )}
        {!pc && notice && (
          <KButton className="w-full" onClick={close}>
            Back to chat
          </KButton>
        )}
      </div>
    </dialog>
  );
}
