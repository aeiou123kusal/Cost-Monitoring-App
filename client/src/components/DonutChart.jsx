// Categorical palette, fixed order (never cycled/reassigned per data change) -
// see the dataviz skill's reference palette. Slot 1-4 clear the adjacent-pair
// CVD/contrast gates in both directions for up to ~5 series before folding to "Other".
export const CATEGORICAL_COLORS = [
  "#2a78d6", // blue
  "#eb6834", // orange
  "#1baf7a", // aqua
  "#eda100", // yellow
  "#e87ba4", // magenta
  "#4a3aa7", // violet
  "#e34948", // red
  "#008300", // green
];

// data: [{ label, value }] - color is assigned by fixed index, not by value/rank.
export default function DonutChart({ title, data, formatValue = (n) => n.toLocaleString(), emptyText = "No data yet" }) {
  const total = data.reduce((a, d) => a + (d.value || 0), 0);
  let cursor = 0;
  const withColor = data.map((d, i) => ({ ...d, color: CATEGORICAL_COLORS[i % CATEGORICAL_COLORS.length] }));
  const stops = withColor
    .filter((d) => d.value > 0)
    .map((d) => {
      const pct = total > 0 ? (d.value / total) * 100 : 0;
      const start = cursor;
      cursor += pct;
      return `${d.color} ${start}% ${cursor}%`;
    });
  const gradient = stops.length > 0 ? `conic-gradient(${stops.join(", ")})` : null;

  return (
    <div className="donut-card">
      <div className="donut-card-title">{title}</div>
      {total <= 0 ? (
        <div className="donut-empty">{emptyText}</div>
      ) : (
        <>
          <div className="donut-wrap">
            <div className="donut-ring" style={{ background: gradient }}>
              <div className="donut-hole">
                <div className="donut-total">{formatValue(total)}</div>
                <div className="donut-total-label">Total</div>
              </div>
            </div>
          </div>
          <ul className="donut-legend">
            {withColor.filter((d) => d.value > 0).map((d) => (
              <li key={d.label}>
                <span className="donut-swatch" style={{ background: d.color }} />
                <span className="donut-legend-label">{d.label}</span>
                <span className="donut-legend-value">{formatValue(d.value)}</span>
                <span className="donut-legend-pct">{total > 0 ? ((d.value / total) * 100).toFixed(1) : "0.0"}%</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
