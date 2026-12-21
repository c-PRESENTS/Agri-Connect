import {
  ArrowRight,
  Building2,
  GraduationCap,
  ShoppingBasket,
  Sprout,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSafeReturnPath } from "@/lib/auth-utils";

const accountTypes = [
  {
    id: "buyer",
    title: "Buyer / Customer",
    description: "Shop from local growers and manage your orders.",
    icon: ShoppingBasket,
    role: "buyer",
    defaultReturnTo: "/",
  },
  {
    id: "seller",
    title: "Farmer / Seller",
    description: "Manage your farm and product listings.",
    icon: Sprout,
    role: "farmer",
    defaultReturnTo: "/seller",
  },
  {
    id: "organization",
    title: "Organization staff",
    description: "Open your approved organization workspace.",
    icon: Building2,
    role: "buyer",
    defaultReturnTo: "/regional-organisation",
  },
  {
    id: "student",
    title: "Student",
    description: "Continue to student services; eligibility is checked after sign-in.",
    icon: GraduationCap,
    role: "buyer",
    defaultReturnTo: "/student/dashboard",
  },
] as const;

export function LoginOptionsPanel({ returnTo }: { returnTo?: string }) {
  return (
    <div className="grid gap-3" data-testid="login-options">
      {accountTypes.map((account) => {
        const requestedDestination = returnTo === "/" ? null : returnTo ?? null;
        const destination = getSafeReturnPath(requestedDestination, account.defaultReturnTo);
        const signInUrl =
          `/api/auth/replit/login?returnTo=${encodeURIComponent(destination)}` +
          `&role=${account.role}`;
        const Icon = account.icon;

        return (
          <a
            key={account.id}
            href={signInUrl}
            data-testid={`login-option-${account.id}`}
            aria-label={`Continue with Replit as ${account.title}`}
            className="group flex min-h-16 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:border-emerald-600 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-slate-900">{account.title}</span>
              <span className="mt-0.5 block text-xs leading-5 text-slate-600">
                {account.description}
              </span>
            </span>
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-emerald-800 transition-transform group-hover:translate-x-0.5"
            />
          </a>
        );
      })}
    </div>
  );
}

export function OrganizationLoginLink() {
  return (
    <p className="text-center text-xs leading-5 text-slate-600">
      Platform owner?{" "}
      <a
        href="/login?loginContext=organization&returnTo=%2Fadmin%2Fcontrol-centre"
        data-testid="link-platform-owner-login"
        className="font-bold text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
      >
        Continue to the platform control centre
      </a>
    </p>
  );
}

export function LoginOptionsDialog({
  open,
  onOpenChange,
  returnTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnTo?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md border-emerald-900/10 bg-[#f6f8f1]"
        data-testid="dialog-login-options"
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-black text-slate-900">
            Choose your account type
          </DialogTitle>
          <DialogDescription>
            Select how you use AgriConnect. You’ll continue securely with Replit.
          </DialogDescription>
        </DialogHeader>
        <OrganizationLoginLink />
        <LoginOptionsPanel returnTo={returnTo} />
      </DialogContent>
    </Dialog>
  );
}
