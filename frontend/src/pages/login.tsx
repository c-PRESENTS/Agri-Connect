import { useEffect } from "react";
import { ArrowRight, LockKeyhole, ShieldCheck, Sprout, Truck } from "lucide-react";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { getLoginReturnPath, getSafeReturnPath } from "@/lib/auth-utils";
import { AgriConnectLogo } from "@/components/agri-connect-logo";
import {
  LoginOptionsPanel,
  OrganizationLoginLink,
} from "@/components/auth/login-options";

const errorMessages: Record<string, string> = {
  unavailable: "Replit sign-in is temporarily unavailable. Please try again.",
  "invalid-sign-in": "Your sign-in session expired. Please start again.",
  "identity-not-verified": "Your Replit account did not provide a verified email. Verify the email on the Replit account you are using, then try again.",
  "account-not-active": "This AgriConnect account is not active.",
  "not-approved": "This account is signed in, but its verified email does not have active Organisation Control Centre access.",
  "sign-in-cancelled": "Replit did not approve the sign-in. Try again and approve the request if prompted.",
  "sign-in-failed": "We could not complete Replit sign-in. Please try again.",
};

export default function LoginPage() {
  const search = new URLSearchParams(useSearch());
  const [, setLocation] = useLocation();
  const { isAuthenticated, isLoading } = useAuth();
  const role = search.get("role") === "farmer" || search.get("role") === "seller" ? "farmer" : "buyer";
  const requestedReturnTo = search.get("returnTo") || search.get("next");
  const safeRequestedReturnTo = requestedReturnTo
    ? getSafeReturnPath(requestedReturnTo)
    : undefined;
  const isOrganizationLogin =
    search.get("loginContext") === "organization" ||
    safeRequestedReturnTo?.startsWith("/admin") === true ||
    safeRequestedReturnTo?.startsWith("/operator") === true;
  const isPlatformOwnerLogin =
    safeRequestedReturnTo?.startsWith("/admin") === true ||
    safeRequestedReturnTo?.startsWith("/operator") === true;
  const returnTo = getLoginReturnPath(
    search,
    isOrganizationLogin
      ? isPlatformOwnerLogin ? "/admin/control-centre" : "/regional-organisation"
      : role === "farmer" ? "/seller" : "/",
  );
  const error = errorMessages[search.get("error") ?? ""];
  const signInUrl = `/api/auth/replit/login?returnTo=${encodeURIComponent(returnTo)}&role=${role}`;

  useEffect(() => {
    if (!isLoading && isAuthenticated && !error) setLocation(returnTo);
  }, [error, isAuthenticated, isLoading, returnTo, setLocation]);

  return (
    <main className="grid min-h-screen bg-[#f6f8f1] lg:grid-cols-[1.08fr_0.92fr]" data-testid="page-login">
      <section className="relative hidden overflow-hidden bg-[#123c32] p-12 text-white lg:flex lg:flex-col">
        <div className="flex items-center gap-3">
          <AgriConnectLogo className="h-11 w-11 rounded-2xl bg-lime-300" />
          <span><b className="block text-xl">AgriConnect</b><small className="font-bold uppercase tracking-[0.16em] text-lime-300">One connected marketplace</small></span>
        </div>
        <div className="relative z-10 my-auto max-w-xl">
          <p className="text-xs font-black uppercase tracking-[0.22em] text-lime-300">Secure access for everyone</p>
          <h1 className="mt-5 text-5xl font-black leading-[1.04]">Grow, trade and collaborate from one trusted account.</h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-white/65">Buyers, farmers, logistics teams, students and organisation staff now use the same Replit sign-in.</p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[["Marketplace", Sprout], ["Logistics", Truck], ["Protected", ShieldCheck]].map(([label, Icon]) => (
              <div key={label as string} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <Icon className="h-5 w-5 text-lime-300" /><p className="mt-4 text-sm font-bold">{label as string}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-emerald-950/5">
          <span className="inline-flex rounded-xl bg-emerald-50 p-3 text-emerald-700"><LockKeyhole className="h-5 w-5" /></span>
          <h2 className="mt-5 text-3xl font-black tracking-tight">Welcome to AgriConnect</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">One secure Replit sign-in, with access based on your verified account and approved memberships.</p>
          {error && <p className="mt-5 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}
          {isOrganizationLogin ? (
            <>
              <h3 className="mt-5 text-lg font-black">
                {isPlatformOwnerLogin ? "Platform owner sign-in" : "Organization account sign-in"}
              </h3>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                {isPlatformOwnerLogin
                  ? "Use the configured owner’s Replit account to open the platform control centre."
                  : "Use the Replit account linked to your approved organization membership. You will enter the organization workspace, not platform-wide administration."}
              </p>
              <a data-testid="login-btn" href={signInUrl} className="mt-7 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#173f35] text-sm font-black text-white hover:bg-[#255c4c]">
                {isPlatformOwnerLogin ? "Continue as platform owner" : "Continue as organization staff"}
                <ArrowRight className="h-4 w-4" />
              </a>
              <p className="mt-4 text-center text-xs leading-5 text-slate-500">
                {isPlatformOwnerLogin ? "Organization staff member?" : "Platform owner?"}{" "}
                <a
                  className="font-bold text-emerald-800 underline"
                  href={isPlatformOwnerLogin
                    ? "/login?loginContext=organization&returnTo=%2Fregional-organisation"
                    : "/login?loginContext=organization&returnTo=%2Fadmin%2Fcontrol-centre"}
                >
                  {isPlatformOwnerLogin ? "Use organization sign-in" : "Use platform owner sign-in"}
                </a>
              </p>
              {search.get("error") === "not-approved" && (
                <a href="/organisation/apply" className="mt-4 block rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center text-sm font-bold text-emerald-900 hover:bg-emerald-100">
                  Request organization administrator access
                </a>
              )}
              <p className="mt-5 text-center text-xs leading-5 text-slate-500">
                Organization workspace access requires an active membership.{" "}
                <a href="/organisation/apply" className="font-bold text-emerald-800 underline">Request administrator access</a>
              </p>
            </>
          ) : (
            <>
              <div className="mt-5">
                <OrganizationLoginLink />
              </div>
              <div className="mt-4">
                <LoginOptionsPanel returnTo={safeRequestedReturnTo} />
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}