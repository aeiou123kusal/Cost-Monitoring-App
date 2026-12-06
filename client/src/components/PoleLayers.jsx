// Finished poles of one tender drawn as a stack: layer on layer with timber spacers, first released at the bottom.
// Poles lie butt-to-top alternately so a layer sits level.
export default function PoleLayers({ list, perLayer, onPick }) {
  const stock = list.filter((p) => !p.isTest).sort((a, b) => (a.releasedOn || "").localeCompare(b.releasedOn || "") || a.serial - b.serial);
  const test = list.filter((p) => p.isTest);
  const layers = [];
  for (let i = 0; i < stock.length; i += perLayer) layers.push(stock.slice(i, i + perLayer));
  const pole = (p, i) => (
    <button key={p.releaseId + ":" + p.serial} onClick={() => onPick(p)} title={`Pole ${p.serial < 0 ? "(old)" : p.serial} · released ${p.releasedOn}`}
      className={"lp" + (i % 2 ? " flip" : "") + (p.failed ? " bad" : "") + (p.override ? " gold" : "") + (p.isTest ? " test" : "")}>
      <span>{p.serial < 0 ? "OLD" : p.serial}{p.isTest ? " T" : ""}</span>
    </button>
  );
  return (
    <div className="stackyard">
      {[...layers].reverse().map((l, k) => { const no = layers.length - k; return (
        <div key={no} className="layer" style={{ animationDelay: `${Math.min(no - 1, 14) * 0.09}s` }}>
          <b>L{no}</b>
          <div className="layer-poles" style={{ gridTemplateColumns: `repeat(${perLayer}, 1fr)` }}>{l.map(pole)}</div>
        </div>); })}
      {layers.length > 0 && <div className="ground">{layers.length} layer(s) · {stock.length} pole(s)</div>}
      {test.length > 0 && <div className="layer" style={{ marginTop: 6 }}><b>Test</b><div className="layer-poles" style={{ gridTemplateColumns: `repeat(${perLayer}, 1fr)` }}>{test.map(pole)}</div></div>}
    </div>
  );
}
