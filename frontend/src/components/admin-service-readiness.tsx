import { useQuery } from "@tanstack/react-query";
import { Activity, AlertCircle, Check, CircleDashed, RefreshCw, ShieldAlert } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";

type ServiceStatus = "unconfigured" | "connected" | "test-only" | "degraded" | "live";

type ServiceReadinessRecord = {
  id: string;
  name: string;
  status: ServiceStatus;
  configured: boolean;
  connectionVerified: boolean;
  workflowReady: boolean;
  reasons: string[];
  checkedAt: string;
};

type ServiceReadinessResponse = {
  checkedAt: string;
  services: ServiceReadinessRecord[];
};

const statusPresentation: Record<ServiceStatus, { label: string; className: string }> = {
  unconfigured: { label: "Unconfigured", className: "border-slate-200 bg-slate-100 text-slate-700" },
  connected: { label: "Connected", className: "border-sky-200 bg-sky-50 text-sky-800" },
  "test-only": { label: "Test only", className: "border-amber-200 bg-amber-50 text-amber-800" },
  degraded: { label: "Degraded", className: "border-orange-200 bg-orange-50 text-orange-800" },
  live: { label: "Live", className: "border-emerald-200 bg-emerald-50 text-emerald-800" },
};

function errorStatus(error: unknown) {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as { status?: number; message?: string };
  const parsed = Number(candidate.message?.match(/^(\d{3}):/)?.[1]);
  return candidate.status ?? (Number.isNaN(parsed) ? undefined : parsed);
}

function formatTimestamp(value?: string) {
  if (!value) return "Time not provided";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function AdminServiceReadiness() {
  const query = useQuery<ServiceReadinessResponse>({
    queryKey: ["/api/admin/services"],
    queryFn: async () => (await apiRequest("GET", "/api/admin/services")).json(),
    staleTime: 30_000,
    retry: false,
  });

  const forbidden = errorStatus(query.error) === 401 || errorStatus(query.error) === 403;

  return (
    <section className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm" aria-labelledby="service-readiness-title">
      <div className="flex flex-col gap-3 border-b border-emerald-950/10 bg-[#f4f8f1] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e4efe1] text-emerald-900">
            <Activity className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 id="service-readiness-title" className="text-sm font-extrabold text-slate-900">Service readiness</h2>
            <p className="mt-0.5 text-xs text-slate-600">Read-only connection checks. No payments, bookings or messages are sent.</p>
          </div>
        </div>
        <div className="flex items-center gap-3 sm:justify-end">
          {query.data?.checkedAt && (
            <span className="text-[11px] text-slate-500">Checked {formatTimestamp(query.data.checkedAt)}</span>
          )}
          <button
            type="button"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-2.5 text-xs font-bold text-emerald-950 transition-colors hover:bg-emerald-50 disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {query.isLoading ? (
          <div className="space-y-2.5" aria-label="Loading service readiness">
            {[0, 1, 2].map((item) => <div key={item} className="h-[4.5rem] animate-pulse rounded-xl bg-[#f2f5f0]" />)}
          </div>
        ) : query.isError ? (
          <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            {forbidden ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />}
            <div className="min-w-0">
              <p className="text-sm font-bold text-amber-950">{forbidden ? "Access could not be confirmed" : "Service status unavailable"}</p>
              <p className="mt-1 text-xs leading-relaxed text-amber-900/80">
                {forbidden
                  ? "This owner-only report requires an authorized session. No service readiness is implied."
                  : "The service monitor did not return a status report. No service readiness is implied."}
              </p>
              <button type="button" onClick={() => void query.refetch()} className="mt-2 text-xs font-extrabold text-emerald-900 underline underline-offset-2">
                Try again
              </button>
            </div>
          </div>
        ) : !query.data?.services?.length ? (
          <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-[#fafbf9] px-4 py-5">
            <CircleDashed className="h-4 w-4 shrink-0 text-slate-500" />
            <p className="text-sm text-slate-600">No services were included in the latest report.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {query.data.services.map((service) => {
              const status = statusPresentation[service.status] ?? statusPresentation.degraded;
              return (
                <article key={service.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{service.name}</h3>
                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${status.className}`}>
                          {status.label}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">ID: {service.id} · Checked {formatTimestamp(service.checkedAt)}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[10px] sm:min-w-[17rem]">
                      {[
                        ["Configured", service.configured],
                        ["Connection verified", service.connectionVerified],
                        ["Workflow ready", service.workflowReady],
                      ].map(([label, value]) => (
                        <div key={String(label)} className="flex items-center gap-1.5 text-slate-600">
                          {value ? <Check className="h-3 w-3 shrink-0 text-emerald-700" /> : <CircleDashed className="h-3 w-3 shrink-0 text-slate-400" />}
                          <span>{label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  {service.reasons?.length > 0 && (
                    <ul className="mt-2 space-y-1 border-l-2 border-amber-300 pl-3 text-xs leading-relaxed text-slate-600">
                      {service.reasons.map((reason, index) => <li key={`${service.id}-${index}`}>{reason}</li>)}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
