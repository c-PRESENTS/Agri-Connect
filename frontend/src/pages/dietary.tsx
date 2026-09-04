import { useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { DietaryComingSoon } from "@/components/dietary-coming-soon";
import { TopNavigation } from "@/components/top-navigation";
import { Button } from "@/components/ui/button";

const PLAN_TABS = [
  { id: "keto", label: "Keto" },
  { id: "vegan", label: "Vegan" },
  { id: "high-protein", label: "High Protein" },
  { id: "diabetic", label: "Diabetic" },
];

export default function DietaryPage() {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const subcategory = useMemo(
    () => new URLSearchParams(search).get("subcategory") || "keto",
    [search],
  );

  const selectPlan = (id: string) => setLocation(`/dietary?subcategory=${id}`);

  return (
    <div className="min-h-[100dvh] bg-[#f4f7f2] text-slate-900">
      <TopNavigation />
      <div className="border-b border-emerald-900/10 bg-white/90 px-3 py-2.5 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-[1550px] items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setLocation("/")}
            className="mr-1 h-8 shrink-0 gap-1.5 rounded-lg px-2 text-xs font-bold text-slate-500 hover:text-emerald-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Marketplace
          </Button>
          <span className="h-5 w-px bg-slate-200" />
          {PLAN_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectPlan(tab.id)}
              className={`shrink-0 rounded-lg border px-4 py-1.5 text-xs font-black uppercase tracking-wide transition-all ${
                subcategory === tab.id
                  ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-600 hover:-translate-y-0.5 hover:border-emerald-400 hover:text-emerald-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
          <div className="ml-auto hidden items-center gap-1.5 whitespace-nowrap text-[11px] font-bold text-emerald-800 sm:flex">
            <ShieldCheck className="h-4 w-4" /> Verified farmers · real ingredients
          </div>
        </div>
      </div>
      <main className="mx-auto max-w-[1550px]">
        <DietaryComingSoon subcategoryId={subcategory} standalone />
      </main>
    </div>
  );
}