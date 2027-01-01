import { forwardRef, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ArrowUp, Mic, Plus, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconButton } from "./ui";

interface Props {
  running?: boolean;
  blocked?: boolean;
  input?: { value: string; setValue: Dispatch<SetStateAction<string>> };
  onSend: (text: string) => void;
  onStop?: () => void;
  onVoice?: () => void;
  placeholder?: string | undefined;
  hint?: boolean;
  className?: string;
  draft?: { text: string; nonce: number } | null;
}

export const Composer = forwardRef<HTMLTextAreaElement, Props>(
  ({ running, blocked, input, onSend, onStop, onVoice, placeholder = "Ask Kernel Axiom to do something", hint, className, draft }, ref) => {
    const [localValue, setLocalValue] = useState("");
    const { value, setValue } = input ?? { value: localValue, setValue: setLocalValue };
    const [reading, setReading] = useState(false);
    const [fileError, setFileError] = useState("");
    const fileRef = useRef<HTMLInputElement>(null);
    useEffect(() => { if (draft) setLocalValue(draft.text); }, [draft]);
    const submit = () => {
      const t = value.trim();
      if (!t || blocked || reading) return;
      onSend(t);
      setValue("");
    };
    return (
      <div className={className}><form
        className={cn("ka-composer glass flex flex-wrap items-center gap-1 rounded-2xl p-2")}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input ref={fileRef} type="file" accept=".txt,.md,.csv,.json,.log" className="hidden" onChange={async e => {
          const file = e.target.files?.[0]; if (!file) return;
          setReading(true);
          setFileError("");
          if (file.size > 100000) setFileError("Choose a text file smaller than 100 KB.");
          else try { const text = await file.text(); setValue(v => `${v}${v ? "\n\n" : ""}Attached file: ${file.name}\n\n${text}`); }
          catch { setFileError("Couldn't read this file."); }
          setReading(false);
          e.target.value = "";
        }} />
        <IconButton type="button" label="Attach text file" disabled={reading} onClick={() => fileRef.current?.click()} className="order-2 size-9 min-w-9 text-muted-foreground">
          <Plus className="size-5" aria-hidden />
        </IconButton>
        <label className="sr-only" htmlFor="composer">
          Message
        </label>
        <textarea
          id="composer"
          ref={ref}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          className="order-1 max-h-40 min-h-12 w-full resize-none bg-transparent px-2 py-2.5 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:outline-none"
        />
        {hint && !value && (
          <kbd className="order-3 hidden font-mono text-xs text-muted-foreground sm:block">Ctrl K</kbd>
        )}
        {onVoice && !running && !blocked && (
          <IconButton type="button" label="Voice mode" className="order-4 ml-auto size-9 min-w-9" onClick={onVoice}>
            <Mic className="size-5" aria-hidden />
          </IconButton>
        )}
        {running && <IconButton type="submit" label="Send steering instruction" className="order-4 ml-auto size-9 min-w-9" disabled={blocked || reading || !value.trim()}><ArrowUp className="size-4" aria-hidden /></IconButton>}
        {running ? (
          <IconButton type="button" variant="primary" label="Stop" className="order-5 size-9 min-w-9" onClick={onStop}>
            <Square className="size-4 fill-current" aria-hidden />
          </IconButton>
        ) : (
          <IconButton type="submit" variant="primary" label="Send" className="order-5 size-9 min-w-9" disabled={blocked || reading || !value.trim()}>
            <ArrowUp className="size-5" aria-hidden />
          </IconButton>
        )}
      </form>{fileError && <p role="alert" className="mt-2 text-sm text-destructive">{fileError}</p>}</div>
    );
  },
);
Composer.displayName = "Composer";
