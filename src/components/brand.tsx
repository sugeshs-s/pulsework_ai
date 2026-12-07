import { Link } from "react-router-dom";

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5" aria-label="PulseWorks AI home">
      <span
        aria-hidden="true"
        className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-xs font-bold tracking-tight text-white shadow-sm"
      >
        PW
      </span>
      <span className={`text-base font-bold tracking-tight ${light ? "text-white" : "text-slate-950"}`}>
        PulseWorks<span className={light ? "text-teal-200" : "text-teal-600"}> AI</span>
      </span>
    </Link>
  );
}
