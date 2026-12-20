import type { EngineId } from "../../../shared/contract";

export type LocalStatus = "checking" | "up" | "down";

interface Props {
  value: EngineId;
  cloudAvailable: boolean;
  localStatus: LocalStatus;
  disabled: boolean;
  onChange: (e: EngineId) => void;
}

const OPTIONS: { id: EngineId; label: string }[] = [
  { id: "rules", label: "Rules only" },
  { id: "cloud", label: "Cloud" },
  { id: "local", label: "Operator tunnel" },
];

const LOCAL_NOTE: Record<LocalStatus, string | null> = {
  checking: "Checking the operator tunnel.",
  up: null,
  down: "Operator tunnel unavailable.",
};

export function EngineSwitch({ cloudAvailable, value, localStatus, disabled, onChange }: Props) {
  const note = [LOCAL_NOTE[localStatus], !cloudAvailable && "Cloud inference unavailable."].filter(Boolean).join(" ");
  return (
    <div className="engine-wrap">
      <fieldset className="engine" disabled={disabled}>
        <legend className="engine-legend">Engine</legend>
        <div className="engine-options">
          {OPTIONS.map((o) => {
            const off = o.id === "local" ? localStatus !== "up" : o.id === "cloud" && !cloudAvailable;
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
