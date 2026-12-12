interface Props {
  label: string;
  heading: string;
  sub: string;
  progress?: string;
}

export function Hero({ label, heading, sub, progress }: Props) {
  return (
    <div className="hero">
      <div>
        <div className="eyebrow">{label}</div>
        <h2>{heading}</h2>
        <p>{sub}</p>
      </div>
      {progress && <div className="progressnum">{progress}</div>}
    </div>
  );
}
