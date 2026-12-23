import { getSafeAppReturnPath } from "@shared/auth-navigation";

export function isUnauthorizedError(error: Error): boolean {
  return /^401: .*Unauthorized/.test(error.message);
}

export function getSafeReturnPath(value: string | null, fallback = "/"): string {
  return getSafeAppReturnPath(value, fallback);
}

export function getLoginReturnPath(
  searchParams: Pick<URLSearchParams, "get">,
  fallback = "/",
): string {
  const destination = searchParams.get("returnTo") || searchParams.get("next");
  return getSafeReturnPath(destination, fallback);
}

export function getLoginPath(returnPath: string): string {
  const safe = getSafeReturnPath(returnPath, "/");
  return `/login?returnTo=${encodeURIComponent(safe)}`;
}

// Redirect to login with a toast notification
export function redirectToLogin(toast?: (options: { title: string; description: string; variant: string }) => void) {
  if (toast) {
    toast({
      title: "Unauthorized",
      description: "You are logged out. Logging in again...",
      variant: "destructive",
    });
  }
  setTimeout(() => {
    window.location.href = "/login";
  }, 500);
}
