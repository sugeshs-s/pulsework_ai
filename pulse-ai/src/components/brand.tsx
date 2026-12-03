import { Activity } from "lucide-react";
import { Link } from "react-router-dom";

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5" aria-label="PulseWorks AI home">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm">
        <Activity size={20} strokeWidth={2.5} aria-hidden="true" />
      </span>
      <span className={`text-base font-bold tracking-tight ${light ? "text-white" : "text-slate-950"}`}>
        PulseWorks<span className="text-teal-600"> AI</span>
      </span>
    </Link>
  );
}
