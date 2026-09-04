import { ArrowRight, GraduationCap, ShieldCheck } from "lucide-react";
import { Link } from "wouter";

export default function StudentLoginPage() {
  const signInUrl = `/api/auth/replit/login?returnTo=${encodeURIComponent("/farmers-help/student")}`;
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4">
      <div className="w-full max-w-md rounded-3xl border bg-white p-8 text-center shadow-lg">
        <GraduationCap className="mx-auto h-11 w-11 text-primary" />
        <h1 className="mt-4 text-2xl font-black">Student Help Point</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Sign in with Replit using the verified institutional email connected to your active student access.</p>
        <a data-testid="student-login-btn" href={signInUrl} className="mt-7 flex h-12 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-black text-primary-foreground">
          Continue with Replit <ArrowRight className="h-4 w-4" />
        </a>
        <div className="mt-5 flex gap-2 rounded-xl border p-3 text-left text-xs leading-5 text-muted-foreground"><ShieldCheck className="h-4 w-4 shrink-0 text-primary" />Signing in does not grant student access unless your institutional entitlement is active.</div>
        <Link href="/login" className="mt-6 block text-sm text-primary underline">Marketplace sign in</Link>
      </div>
    </main>
  );
}