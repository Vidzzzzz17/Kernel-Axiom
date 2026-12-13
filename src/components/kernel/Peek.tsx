import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  MessageCircle,
  Mic,
  NotebookPen,
  Pin,
  Sparkles,
  X,
} from "lucide-react";
import { android, nativeAction } from "@/lib/kernel/android";
import { empty, phases, type PeekAction, type Snapshot } from "@/lib/kernel/peek";
import { Orb } from "./Orb";
import "./peek.css";

const shortcuts = [
  ["resume", "Chat", MessageCircle],
  ["voice", "Voice", Mic],
  ["notes", "Notes", NotebookPen],
  ["prompts", "Prompts", Sparkles],
] as const;

function Face({ phase, big = false }: { phase: Snapshot["phase"]; big?: boolean }) {
  const state =
    phase === "error"
      ? "confused"
      : phase === "done"
        ? "celebrating"
        : phase === "approval"
          ? "needs-approval"
          : phase === "paused"
            ? "sleeping"
            : phase === "ready"
              ? "looking"
              : "thinking";
  return (
    <span aria-hidden className="peek-face">
      <Orb size={big ? 64 : 27} state={state} follow={big} />
      <span className="peek-badge">
        {phase === "done" ? (
          <Check size={13} />
        ) : phase === "error" || phase === "approval" ? (
          "!"
        ) : phase === "paused" ? (
          "Ⅱ"
        ) : (
          "•••"
        )}
      </span>
    </span>
  );
}

type Props = {
  status: Snapshot;
  onAction: (action: PeekAction) => void;
  step?: string | undefined;
  floating?: boolean;
};
export function Peek({ status, onAction, step, floating = false }: Props) {
  const { phase, done, total } = status;
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const [notice, setNotice] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = window.axiomPeek;
  const desktop = window.kernel?.peek;
  const change = (value: boolean) => {
    setOpen(value);
    setNotice("");
    panel?.command(value ? "expand" : "collapse");
  };
  useEffect(() => {
    if (!open) return;
    if (android)
      void nativeAction("alerts", "get")
        .then((v) => setAlerts(v === "on"))
        .catch(() => setNotice("Status settings unavailable."));
    const close = () => {
      setOpen(false);
      panel?.command("collapse");
    };
    const outside = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        toggle.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    if (floating) window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      window.removeEventListener("blur", close);
    };
  }, [open, panel, floating]);
  const configure = async (option: "square" | "wide" | "alerts") => {
    try {
      if (option === "alerts") {
        const result = await nativeAction("alerts", alerts ? "off" : "on");
        setAlerts(result === "on");
        setNotice(
          result === "on"
            ? "Status updates enabled."
            : result === "off"
              ? "Status updates off."
              : result,
        );
      } else setNotice(await nativeAction("pinWidget", option));
    } catch {
      setNotice("Check your Android widget and notification settings.");
    }
  };
  const label = phases[phase];
  const compact = { ready: "Axiom", approval: "Review", error: "Check" };
  const sub = total
    ? done + " of " + total + " steps complete"
    : phase === "ready"
      ? "Open your daily brief"
      : phase === "done"
        ? "Open your reply"
        : phase === "error"
          ? "Review in chat"
          : phase === "paused"
            ? "Open conversation"
            : phase === "approval"
              ? "Review in Axiom"
              : "In progress";
  return (
    <div
      ref={host}
      className={"axiom-peek" + (floating ? " peek-float" : "") + (open ? " peek-open" : "")}
      data-phase={phase}
    >
      <div className="peek-shell">
        <div className="peek-bar">
          <button
            type="button"
            className="peek-toggle"
            aria-expanded={open}
            aria-label={open ? "Collapse Axiom Peek" : "Open Axiom Peek"}
            ref={toggle}
            onClick={() => change(!open)}
          >
            <Face phase={phase} />
            <span aria-live="polite">
              {phase === "ready" || phase === "approval" || phase === "error"
                ? compact[phase]
                : label}
            </span>
            {!open && (
              <span className="peek-cluster" aria-hidden>
                {shortcuts.map(([key]) => (
                  <i key={key} data-key={key} />
                ))}
              </span>
            )}
            <ChevronDown size={14} aria-hidden />
          </button>
          {open && desktop && (
            <button
              type="button"
              className="peek-pin"
              onClick={() => {
                desktop.pin();
                change(false);
              }}
            >
              <Pin size={14} />
              Pin above windows
            </button>
          )}
          {floating && (
            <button
              type="button"
              aria-label="Hide desktop widget"
              className="peek-close"
              onClick={() => panel?.command("hide")}
            >
              <X size={15} />
            </button>
          )}
        </div>
        {open && (
          <section aria-label="Axiom widgets" className="peek-panel">
            <div className="peek-grid">
              <button
                className="peek-activity"
                type="button"
                aria-label={phase === "ready" ? "Open daily brief" : "Open current conversation"}
                onClick={() => {
                  change(false);
                  onAction(phase === "ready" ? "brief" : "resume");
                }}
              >
                <Face phase={phase} big />
                <span className="peek-lines">
                  <small>AXIOM</small>
                  <strong>{phase === "ready" ? "Companion" : step || label}</strong>
                  <span>{sub}</span>
                  {total > 0 && <progress value={done} max={total} aria-label="Steps completed" />}
                </span>
                <ArrowUpRight size={14} aria-hidden />
              </button>
              <div className="peek-actions">
                {shortcuts.map(([key, name, Icon]) => (
                  <button
                    type="button"
                    key={key}
                    data-key={key}
                    onClick={() => {
                      change(false);
                      onAction(key);
                    }}
                  >
                    <Icon size={15} aria-hidden />
                    {name}
                  </button>
                ))}
              </div>
            </div>
            {android && (
              <div className="peek-settings">
                <span>Home screen</span>
                <button type="button" onClick={() => configure("square")}>
                  + Square
                </button>
                <button type="button" onClick={() => configure("wide")}>
                  + Wide
                </button>
                <button
                  type="button"
                  className="peek-alert"
                  aria-pressed={alerts}
                  onClick={() => configure("alerts")}
                >
                  Lock screen status <b>{alerts ? "On" : "Off"}</b>
                </button>
                {notice && <p role="status">{notice}</p>}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export function FloatingPeek() {
  const [state, setState] = useState(empty);
  useEffect(() => window.axiomPeek?.subscribe(setState), []);
  return <Peek floating status={state} onAction={(action) => window.axiomPeek?.command(action)} />;
}
