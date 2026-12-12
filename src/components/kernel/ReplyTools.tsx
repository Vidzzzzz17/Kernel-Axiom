import { useEffect, useRef, useState } from "react";
import { Share2, Volume2, Square } from "lucide-react";
import { android, nativeAction } from "@/lib/kernel/android";
import { IconButton } from "./ui";

let stopActive: (() => void) | undefined;

export function ReplyTools({ text }: { text: string }) {
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const cancel = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      cancel.current?.();
    },
    [text],
  );

  const read = async () => {
    setError("");
    if (cancel.current) {
      cancel.current();
      return;
    }
    stopActive?.();
    const finish = () => {
      if (cancel.current !== stop) return;
      cancel.current = null;
      stopActive = undefined;
      setReading(false);
    };
    const stop = () => {
      finish();
      if (android) void nativeAction("quiet").catch(() => undefined);
      else window.speechSynthesis.cancel();
    };
    stopActive = cancel.current = stop;
    setReading(true);
    try {
      if (android) {
        await nativeAction("speak", text);
        finish();
      } else {
        const line = new SpeechSynthesisUtterance(text);
        line.onend = finish;
        line.onerror = () => {
          if (cancel.current === stop) setError("Speech unavailable.");
          finish();
        };
        window.speechSynthesis.speak(line);
      }
    } catch (e) {
      if (cancel.current === stop) setError((e as Error).message);
      finish();
    }
  };
  const share = async () => {
    setError("");
    try {
      if (android) await nativeAction("share", text);
      else await navigator.share({ text });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Sharing unavailable. Try Copy reply.");
    }
  };
  return (
    <>
      {(android || typeof speechSynthesis !== "undefined") && (
        <IconButton label={reading ? "Stop reading" : "Read aloud"} onClick={read}>
          {reading ? (
            <Square className="size-4" aria-hidden />
          ) : (
            <Volume2 className="size-4" aria-hidden />
          )}
        </IconButton>
      )}
      {(android || typeof navigator.share === "function") && (
        <IconButton label="Share reply" onClick={share}>
          <Share2 className="size-4" aria-hidden />
        </IconButton>
      )}
      {error && (
        <span className="self-center text-xs text-destructive" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
