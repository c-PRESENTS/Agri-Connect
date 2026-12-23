import { useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { ChevronDown, CircleHelp, Leaf, MapPin, ShoppingCart, UserRound } from "lucide-react";
import { DietaryComingSoon } from "@/components/dietary-coming-soon";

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
    <div className="min-h-[100dvh] bg-[#f6f8f5] text-slate-900">
      <header className="h-[49px] border-b border-[#dfe7e0] bg-white px-4 shadow-[0_1px_4px_rgba(28,65,44,.05)]">
        <div className="mx-auto flex h-full max-w-[1280px] items-center gap-4">
          <button onClick={() => setLocation("/")} className="flex w-[145px] shrink-0 items-center gap-2 text-left">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#30a45c] text-white"><Leaf className="h-5 w-5" /></span>
            <span><strong className="block text-[13px] leading-none">AgriConnect</strong><small className="mt-0.5 block text-[7px] font-bold text-[#4a735a]">Eat Smart. Live Healthy.</small></span>
          </button>
          <nav className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {PLAN_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectPlan(tab.id)}
              className={`h-8 shrink-0 rounded-md border px-3 text-[9px] font-extrabold uppercase transition-all ${
                subcategory === tab.id
                  ? "border-[#69b98a] bg-[#effaf2] text-[#15723e] shadow-sm"
                  : "border-[#dfe7e0] bg-white text-[#26342c] hover:border-[#69b98a]"
              }`}
            >
              <Leaf className="mr-1 inline h-3 w-3" /> {tab.label}
            </button>
          ))}
            <button className="h-8 shrink-0 rounded-md border border-[#dfe7e0] bg-white px-3 text-[9px] font-extrabold uppercase"><Leaf className="mr-1 inline h-3 w-3" /> Mediterranean</button>
            <button className="h-8 shrink-0 rounded-md border border-[#dfe7e0] bg-white px-3 text-[9px] font-bold">More <ChevronDown className="ml-1 inline h-3 w-3" /></button>
          </nav>
          <div className="hidden shrink-0 items-center gap-4 text-[9px] font-semibold text-[#34443a] lg:flex">
            <button onClick={() => setLocation("/support")}><CircleHelp className="mr-1 inline h-3.5 w-3.5" />Help</button>
            <button onClick={() => setLocation("/map")}><MapPin className="mr-1 inline h-3.5 w-3.5" />Map</button>
            <button onClick={() => setLocation("/cart")} aria-label="Cart"><ShoppingCart className="h-4 w-4" /></button>
            <button onClick={() => setLocation("/my-profile")} aria-label="Profile" className="grid h-7 w-7 place-items-center rounded-full border border-[#dfe7e0]"><UserRound className="h-4 w-4" /></button>
          </div>
        </div>
      </header>
      <main>
        <DietaryComingSoon subcategoryId={subcategory} standalone />
      </main>
    </div>
  );
}