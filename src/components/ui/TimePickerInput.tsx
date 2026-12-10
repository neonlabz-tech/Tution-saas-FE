import { useEffect, useRef, useState } from "react";
import { Check, Clock } from "lucide-react";
import { cn } from "@/lib/utils";

interface TimePickerInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  align?: "left" | "right";
  "aria-label"?: string;
}

function parse24h(val: string): { hour12: number; minute: number; meridiem: "am" | "pm" } {
  const m = /^(\d{1,2}):(\d{2})$/.exec((val || "").trim());
  if (!m) return { hour12: 12, minute: 0, meridiem: "pm" };
  const h24 = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  const meridiem: "am" | "pm" = h24 >= 12 ? "pm" : "am";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute: min, meridiem };
}

function to24h(hour12: number, minute: number, meridiem: "am" | "pm"): string {
  let h24 = hour12 % 12;
  if (meridiem === "pm") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatDisplay(val: string): string {
  const { hour12, minute, meridiem } = parse24h(val);
  return `${String(hour12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${meridiem}`;
}

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

export function TimePickerInput({
  value,
  onChange,
  disabled,
  align = "left",
  "aria-label": ariaLabel,
}: TimePickerInputProps) {
  const [open, setOpen] = useState(false);
  const parsed = parse24h(value);
  const [draftHour, setDraftHour] = useState(parsed.hour12);
  const [draftMinute, setDraftMinute] = useState(parsed.minute);
  const [draftMeridiem, setDraftMeridiem] = useState<"am" | "pm">(parsed.meridiem);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const p = parse24h(value);
    setDraftHour(p.hour12);
    setDraftMinute(p.minute);
    setDraftMeridiem(p.meridiem);
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const confirm = () => {
    onChange(to24h(draftHour, draftMinute, draftMeridiem));
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex h-10 w-full items-center justify-between rounded-xl border border-line bg-surface px-3.5 text-sm text-ink transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60",
          open && "border-primary ring-2 ring-primary/15",
        )}
      >
        <span className="num">{value ? formatDisplay(value) : "Select time"}</span>
        <Clock className="h-4 w-4 text-muted" />
      </button>

      {open && (
        <div
          className={cn(
            "absolute top-full z-50 mt-1.5 w-52 rounded-2xl border border-line bg-surface p-2 shadow-xl",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          <div className="grid grid-cols-3 gap-1">
            <div className="max-h-36 overflow-y-auto pr-0.5">
              {HOURS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setDraftHour(h)}
                  className={cn(
                    "num mb-0.5 block w-full rounded-lg py-1.5 text-center text-xs font-semibold transition",
                    draftHour === h
                      ? "bg-primary text-white"
                      : "text-ink hover:bg-surface-2",
                  )}
                >
                  {String(h).padStart(2, "0")}
                </button>
              ))}
            </div>

            <div className="max-h-36 overflow-y-auto pr-0.5">
              {MINUTES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDraftMinute(m)}
                  className={cn(
                    "num mb-0.5 block w-full rounded-lg py-1.5 text-center text-xs font-semibold transition",
                    draftMinute === m
                      ? "bg-primary text-white"
                      : "text-ink hover:bg-surface-2",
                  )}
                >
                  {String(m).padStart(2, "0")}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1">
              {(["am", "pm"] as const).map((mer) => (
                <button
                  key={mer}
                  type="button"
                  onClick={() => setDraftMeridiem(mer)}
                  className={cn(
                    "rounded-lg py-1.5 text-center text-xs font-semibold uppercase transition",
                    draftMeridiem === mer
                      ? "bg-primary text-white"
                      : "text-ink hover:bg-surface-2",
                  )}
                >
                  {mer}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-line pt-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-muted hover:bg-surface-2 hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirm}
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-white transition hover:opacity-90"
            >
              <Check className="h-3.5 w-3.5" />
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
