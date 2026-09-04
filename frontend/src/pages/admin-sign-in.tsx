import { ArrowRight, Leaf, LockKeyhole, ShieldCheck } from "lucide-react";
import { Link, useSearch } from "wouter";
import { getSafeReturnPath } from "@/lib/auth-utils";

export default function AdminSignInPage() {
  const search = new URLSearchParams(useSearch());
  const returnTo = getSafeReturnPath(search.get("returnTo"), "/admin");
  const error = search.get("error") === "not-approved"
    ? "This account does not have active Organisation Control Centre access. Ask an organisation owner to approve your verified Replit email."
    : null;
  const signInUrl = `/api/auth/replit/login?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-950 via-emerald-900 to-lime-900 p-4" data-testid="admin-sign-in-page">
      <div className="w-full max-w-md rounded-3xl border border-white/20 bg-white p-8 shadow-2xl">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-900 text-white"><Leaf /></div>
        <h1 className="mt-5 text-2xl font-black">Organisation Portal</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Continue with the Replit account whose verified email was invited by your organisation.</p>
        {error && <p className="mt-5 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
        <a data-testid="admin-login-btn" href={signInUrl} className="mt-7 flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-900 text-sm font-black text-white hover:bg-emerald-800">
          <LockKeyhole className="h-4 w-4" /> Continue with Replit <ArrowRight className="h-4 w-4" />
        </a>
        <div className="mt-5 flex gap-2 rounded-xl border bg-slate-50 p-3 text-xs leading-5 text-slate-600"><ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />Organisation roles and permissions are checked after sign-in.</div>
        <Link href="/" className="mt-6 block text-center text-sm font-semibold text-emerald-800 hover:underline">Back to AgriConnect</Link>
      </div>
    </main>
  );
}