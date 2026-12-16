import { useId } from "react";

const STAR = "M0,-10 C1.3,-1.3 1.3,-1.3 10,0 C1.3,1.3 1.3,1.3 0,10 C-1.3,1.3 -1.3,1.3 -10,0 C-1.3,-1.3 -1.3,-1.3 0,-10Z";

// "intelligent ui", its last i drawn as a beam of light with a star for its dot, like the app's icon.
export function Wordmark() {
  const glow = useId();
  return (
    <span className="wordmark">
      <span className="sr-only">Intelligent UI</span>
      <span aria-hidden="true">intelligent u<svg className="spark-i" viewBox="0 0 36 100">
        <radialGradient id={glow}><stop offset="0" style={{ stopColor: "rgb(var(--glow))", stopOpacity: 0.8 }} /><stop offset="1" style={{ stopColor: "rgb(var(--glow))", stopOpacity: 0 }} /></radialGradient>
        <circle cx="18" cy="20" r="20" fill={`url(#${glow})`} />
        <rect x="11" y="40" width="14" height="60" rx="7" fill="currentColor" />
        <path d={STAR} transform="translate(18 20) scale(1.6)" fill="currentColor" />
      </svg></span>
    </span>
  );
}
