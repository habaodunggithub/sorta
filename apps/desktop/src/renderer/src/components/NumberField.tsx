interface Props {
  label: string;
  /** As typed, so that "0." can be written on the way to "0.5". */
  value: string;
  onChange: (value: string) => void;
}

/** A number with glass buttons, in place of the system's small arrows. */
export function NumberField({ label, value, onChange }: Props) {
  const step = (by: number) => {
    const next = Math.max(0, (Number(value) || 0) + by);
    onChange(String(Math.round(next * 10) / 10));
  };
  return (
    <div className="field numberfield">
      <input
        type="number"
        aria-label={label}
        min="0"
        step="0.1"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => step(-1)}>
        −
      </button>
      <button type="button" aria-label={`Increase ${label}`} onClick={() => step(1)}>
        +
      </button>
    </div>
  );
}
