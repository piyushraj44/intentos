import type { EngineId } from "../../../shared/contract";

export type EngineState = "checking" | "up" | "down";
export type EngineStatus = Record<EngineId, EngineState>;

interface Props {
  value: EngineId;
  status: EngineStatus;
  disabled: boolean;
  onChange: (e: EngineId) => void;
}

const OPTIONS: { id: EngineId; label: string; name: string }[] = [
  { id: "rules", label: "Rules only", name: "Rules" },
  { id: "cloud", label: "Cloud", name: "Cloud" },
  { id: "gemini", label: "Gemini", name: "Gemini" },
  { id: "local", label: "Operator tunnel", name: "Operator tunnel" },
];

function note(status: EngineStatus): string | null {
  const off = OPTIONS.filter((o) => status[o.id] !== "up");
  if (off.some((o) => status[o.id] === "checking")) return "Checking which engines are online.";
  if (off.length === 0) return null;
  return `${off.map((o) => o.name).join(", ").replace(/, ([^,]*)$/, " and $1")} ${off.length > 1 ? "are" : "is"} not available on this server.`;
}

export function EngineSwitch({ value, status, disabled, onChange }: Props) {
  const text = note(status);
  return (
    <div className="engine-wrap">
      <fieldset className="engine" disabled={disabled}>
        <legend className="engine-legend">Engine</legend>
        <div className="engine-options">
          {OPTIONS.map((o) => {
            const off = status[o.id] !== "up";
            return (
              <label key={o.id} className={`engine-option${value === o.id ? " on" : ""}${off ? " off" : ""}`}>
                <input
                  type="radio"
                  name="engine"
                  value={o.id}
                  checked={value === o.id}
                  disabled={off}
                  aria-describedby={off && text ? "engine-note" : undefined}
                  onChange={() => onChange(o.id)}
                />
                {o.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      {text && <p id="engine-note" className="engine-note muted small">{text}</p>}
    </div>
  );
}
