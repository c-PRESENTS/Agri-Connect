import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, Clock3, ShieldCheck } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, getQueryFn } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

type OrganisationApplication = {
  id: string;
  organisationName: string;
  officialEmail: string;
  status: string;
  submittedAt?: string | null;
  reviewReason?: string | null;
};

export default function OrganisationApplicationPage() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const [organisationName, setOrganisationName] = useState("");
  const [region, setRegion] = useState("");
  const [memberCount, setMemberCount] = useState("");
  const [primaryCrop, setPrimaryCrop] = useState("");
  const { data, isLoading, isError } = useQuery<{ applications: OrganisationApplication[] }>({
    queryKey: ["/api/organisation/applications/me"],
  });
  const apply = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/organisation/applications", {
        organisationName,
        region: region || undefined,
        memberCount: memberCount ? Number(memberCount) : undefined,
        primaryCrop: primaryCrop || undefined,
      });
      return response.json();
    },
    onSuccess: () => {
      setOrganisationName("");
      setRegion("");
      setMemberCount("");
      setPrimaryCrop("");
      queryClient.invalidateQueries({ queryKey: ["/api/organisation/applications/me"] });
    },
  });

  const hasPending = (data?.applications ?? []).some((application) =>
    ["pending_review", "documents_required"].includes(application.status),
  );

  return (
    <main className="min-h-screen bg-[#f4f7f2] px-4 py-8 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <Link href="/login?loginContext=organization">
          <a className="text-sm font-bold text-emerald-800 hover:underline">Back to organization sign-in</a>
        </Link>
        <header className="mt-5 rounded-3xl bg-[#123c32] p-6 text-white shadow-lg sm:p-8">
          <Building2 className="h-8 w-8 text-lime-300" />
          <h1 className="mt-4 text-3xl font-black">Request organization administrator access</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-emerald-50/80">
            Apply using your signed-in Replit account. A platform administrator reviews every request before access is granted.
          </p>
          <div className="mt-5 flex gap-3 rounded-2xl border border-white/15 bg-white/5 p-4 text-sm leading-6">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-lime-300" />
            <p>Approval gives the designated organization administrator access to platform-wide records. Other organization staff do not receive that access automatically.</p>
          </div>
        </header>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-black">Applicant account</h2>
          <p className="mt-1 text-sm text-slate-500">{user?.email || "Signed-in account"}</p>
          <form
            className="mt-6 grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              apply.mutate();
            }}
          >
            <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">
              Organization name
              <input required minLength={2} maxLength={200} value={organisationName} onChange={(event) => setOrganisationName(event.target.value)} className="h-11 rounded-xl border border-slate-300 px-3 font-normal" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              Region
              <input maxLength={180} value={region} onChange={(event) => setRegion(event.target.value)} className="h-11 rounded-xl border border-slate-300 px-3 font-normal" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              Organization member count
              <input type="number" min="0" max="10000000" value={memberCount} onChange={(event) => setMemberCount(event.target.value)} className="h-11 rounded-xl border border-slate-300 px-3 font-normal" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">
              Primary crop or activity
              <input maxLength={200} value={primaryCrop} onChange={(event) => setPrimaryCrop(event.target.value)} className="h-11 rounded-xl border border-slate-300 px-3 font-normal" />
            </label>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={apply.isPending || hasPending || organisationName.trim().length < 2} className="bg-[#173f35] hover:bg-[#255c4c]">
                {apply.isPending ? "Submitting…" : hasPending ? "Application already under review" : "Submit for review"}
              </Button>
              {apply.isError && <p role="alert" className="mt-3 text-sm text-rose-700">{apply.error.message}</p>}
              {apply.isSuccess && <p role="status" className="mt-3 text-sm font-semibold text-emerald-800">Application submitted. You can check its status below.</p>}
            </div>
          </form>
        </section>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-black">Your applications</h2>
          {isLoading ? <p className="mt-4 text-sm text-slate-500">Loading applications…</p> : null}
          {isError ? <p role="alert" className="mt-4 text-sm text-rose-700">Applications could not be loaded. Refresh the page and try again.</p> : null}
          {!isLoading && !isError && !data?.applications.length ? <p className="mt-4 text-sm text-slate-500">No organization applications yet.</p> : null}
          <div className="mt-4 grid gap-3">
            {(data?.applications ?? []).map((application) => {
              const approved = application.status === "approved";
              return (
                <article key={application.id} className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-bold">{application.organisationName}</p>
                    <p className="mt-1 text-xs text-slate-500">{application.officialEmail}</p>
                    {application.reviewReason && <p className="mt-2 text-sm text-slate-600">{application.reviewReason}</p>}
                  </div>
                  <div className="flex items-center gap-2 text-sm font-semibold capitalize">
                    {approved ? <CheckCircle2 className="h-4 w-4 text-emerald-700" /> : <Clock3 className="h-4 w-4 text-amber-600" />}
                    {application.status.replaceAll("_", " ")}
                    {approved && <Button size="sm" onClick={() => setLocation("/admin/control-centre")}>Open control centre</Button>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
