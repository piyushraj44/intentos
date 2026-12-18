import type { EngineId } from "../../../shared/contract";

export type LocalStatus = "checking" | "up" | "down";

interface Props {
  value: EngineId;
  localStatus: LocalStatus;
  disabled: boolean;
  onChange: (e: EngineId) => void;
}

const OPTIONS: { id: EngineId; label: string }[] = [
  { id: "cloud", label: "Cloud" },
  { id: "local", label: "Local (fine-tuned)" },
];

const LOCAL_NOTE: Record<LocalStatus, string | null> = {
  checking: "Checking whether Local is online.",
  up: null,
  down: "Local is offline right now, so Cloud will answer.",
};

export function EngineSwitch({ value, localStatus, disabled, onChange }: Props) {
  const note = LOCAL_NOTE[localStatus];
  return (
    <div className="engine-wrap">
      <fieldset className="engine" disabled={disabled}>
        <legend className="engine-legend">Engine</legend>
        <div className="engine-options">
          {OPTIONS.map((o) => {
            const off = o.id === "local" && localStatus !== "up";
            return (
              <label key={o.id} className={`engine-option${value === o.id ? " on" : ""}${off ? " off" : ""}`}>
                <input
                  type="radio"
                  name="engine"
                  value={o.id}
                  checked={value === o.id}
                  disabled={off}
                  aria-describedby={off && note ? "engine-note" : undefined}
                  onChange={() => onChange(o.id)}
                />
                {o.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      {note && <p id="engine-note" className="engine-note muted small">{note}</p>}
    </div>
  );
}
