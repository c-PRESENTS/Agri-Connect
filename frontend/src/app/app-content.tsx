import { lazy, Suspense, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Toaster } from "@/components/ui/toaster";
import { useAuth } from "@/hooks/use-auth";
import { usePageTranslation } from "@/hooks/use-page-translation";
import { SeoManager } from "@/components/seo-manager";
import { AppRoutes, prefetchTopRoutes } from "@/app/routes";
import { AppShell } from "@/app/shell";
import { AppErrorBoundary } from "@/components/error-boundary";
import { CookieConsentBanner } from "@/components/cookie-consent-banner";
import { Loader2 } from "lucide-react";
import { useLocation } from "wouter";

const AIChatAssistant = lazy(() => import("@/components/ai-chat-assistant").then((module) => ({ default: module.AIChatAssistant })));
const ProfileWizard = lazy(() => import("@/components/profile-wizard").then((module) => ({ default: module.ProfileWizard })));
const CompareBar = lazy(() => import("@/components/compare-bar").then((module) => ({ default: module.CompareBar })));
const AccessibilityToolbar = lazy(() => import("@/components/accessibility-toolbar").then((module) => ({ default: module.AccessibilityToolbar })));
const InstallPrompt = lazy(() => import("@/components/install-prompt").then((module) => ({ default: module.InstallPrompt })));

const RTL_LANGS = new Set(["ar", "ur", "fa", "he"]);

function RouteFallback() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-background"
      aria-busy="true"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" aria-hidden="true" />
        <p className="text-sm font-semibold text-emerald-800">Loading page…</p>
      </div>
    </div>
  );
}

function ShellFallback() {
  return null;
}

function I18nRuntime() {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || "en";
  const baseLang = lang.split("-")[0];

  useEffect(() => {
    document.documentElement.lang = baseLang;
    document.documentElement.dir = RTL_LANGS.has(baseLang) ? "rtl" : "ltr";
    localStorage.setItem("agriconnect-lang", baseLang);
  }, [baseLang]);

  return null;
}

function GlobalOverlays() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <CompareBar />
      <AccessibilityToolbar />
      <AIChatAssistant />
      <CookieConsentBanner />
      <InstallPrompt />
    </Suspense>
  );
}

export function AppContent() {
  const { user, isAuthenticated } = useAuth();
  const [location] = useLocation();
  usePageTranslation();
  const isStudentPortalRoute =
    location === "/student-help-point" ||
    location.startsWith("/student/") ||
    location.startsWith("/farmers-help/student");

  useEffect(() => {
    const run = () => prefetchTopRoutes();
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      const id = idleWindow.requestIdleCallback(run, { timeout: 2500 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const timer = globalThis.setTimeout(run, 1500);
    return () => globalThis.clearTimeout(timer);
  }, []);

  return (
    <>
      <I18nRuntime />
      <Toaster />
      <SeoManager />
      {isAuthenticated && user && !user.profileComplete && !isStudentPortalRoute && (
        <Suspense fallback={<ShellFallback />}>
          <ProfileWizard />
        </Suspense>
      )}
      <AppShell>
        <AppErrorBoundary>
          <Suspense fallback={<RouteFallback />}>
            <AppRoutes />
          </Suspense>
        </AppErrorBoundary>
      </AppShell>
      <GlobalOverlays />
    </>
  );
}
