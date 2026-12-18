import type { TokenReport } from "../../../shared/contract";

const fmt = (n: number) => n.toLocaleString();

export function TokenMeter({ tokens }: { tokens: TokenReport }) {
  const { raw, refined, engineIn, engineOut } = tokens;
  const max = Math.max(raw, refined, 1);
  const smaller = refined < raw;
  const diff = Math.abs(raw - refined);
  const pct = raw > 0 ? Math.round((diff / raw) * 100) : 0;
  const engine = engineIn + engineOut;

  return (
    <section className="card meter" aria-labelledby="meter-h">
      <div className="card-head">
        <h3 id="meter-h">Token meter</h3>
        <span className="badge">Estimates</span>
      </div>
      <dl className="bars">
        <div className="bar-row">
          <dt>Your words</dt>
          <dd>
            <span className="bar raw" style={{ width: `${(raw / max) * 100}%` }} />
            <span className="bar-num">{fmt(raw)}</span>
          </dd>
        </div>
        <div className="bar-row">
          <dt>Refined prompt</dt>
          <dd>
            <span className="bar refined" style={{ width: `${(refined / max) * 100}%` }} />
            <span className="bar-num">{fmt(refined)}</span>
          </dd>
        </div>
      </dl>
      <p className="meter-verdict">
        {smaller ? (
          <>Saved about <strong>{fmt(diff)}</strong> tokens ({pct}%) per send.</>
        ) : refined === raw ? (
          <>Same length as what you said. No tokens saved.</>
        ) : (
          <>The prompt is <strong>{fmt(diff)}</strong> tokens ({pct}%) <strong>longer</strong> than what you said. It added structure rather than cutting words.</>
        )}
      </p>
      <p className="muted small">
        Intentos itself spent about {fmt(engine)} tokens to do this ({fmt(engineIn)} in, {fmt(engineOut)} out).
      </p>
    </section>
  );
}
