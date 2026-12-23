import {
  Check,
  Coffee,
  Download,
  Droplets,
  Flame,
  Leaf,
  Moon,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Star,
  Sun,
  Utensils,
  Wheat,
} from "lucide-react";
import type { DietaryMealItem, DietaryPlanData } from "@/components/dietary-coming-soon";

type Props = {
  plan: DietaryPlanData;
  formatPrice: (value: number) => string;
  isFollowing: boolean;
  addedBundles: Set<string>;
  bundlePending: boolean;
  planPending: boolean;
  onFollow: () => void;
  onViewStore: () => void;
  onShare: () => void;
  onDownload: () => void;
  onAddBundle: (meal: DietaryMealItem) => void;
  onBuyPlan: () => void;
};

const nutrientStyles = {
  calories: { icon: Flame, color: "#f97316", track: "#fed7aa" },
  protein: { icon: Utensils, color: "#16a34a", track: "#bbf7d0" },
  totalCarbs: { icon: Wheat, color: "#eab308", track: "#fef08a" },
  netCarbs: { icon: Leaf, color: "#65a30d", track: "#d9f99d" },
  totalFat: { icon: Droplets, color: "#a855f7", track: "#e9d5ff" },
  fibre: { icon: Leaf, color: "#22c55e", track: "#bbf7d0" },
  waterIntake: { icon: Droplets, color: "#0ea5e9", track: "#bae6fd" },
} as const;

const nutrientLabels = {
  calories: "Calories",
  protein: "Protein",
  totalCarbs: "Total Carbs",
  netCarbs: "Net Carbs",
  totalFat: "Total Fat",
  fibre: "Fibre",
  waterIntake: "Water Intake",
} as const;

function MealIcon({ type }: { type: DietaryMealItem["iconType"] }) {
  if (type === "tea") return <Coffee className="h-3.5 w-3.5 text-violet-500" />;
  if (type === "moon") return <Moon className="h-3.5 w-3.5 text-sky-700" />;
  return <Sun className="h-3.5 w-3.5 text-amber-500" />;
}

function MealRow({
  meal,
  formatPrice,
  isAdded,
  pending,
  onAdd,
}: {
  meal: DietaryMealItem;
  formatPrice: (value: number) => string;
  isAdded: boolean;
  pending: boolean;
  onAdd: () => void;
}) {
  const available = meal.products.some((product) => product.availableForCart);
  const action = meal.mealType.includes("BREAKFAST")
    ? "Breakfast"
    : meal.mealType.includes("LUNCH")
      ? "Lunch"
      : meal.mealType.includes("DINNER")
        ? "Dinner"
        : "Snack";

  return (
    <div className="relative grid min-h-[83px] grid-cols-[67px_174px_192px_minmax(205px,1fr)_84px] items-stretch border-b border-[#dfe8e0] bg-white last:border-b-0 max-[900px]:grid-cols-[62px_165px_185px_minmax(190px,1fr)_80px]">
      <div className="relative flex flex-col items-center justify-center border-r border-[#edf1ed] px-1 text-center">
        <span className="absolute left-[13px] top-0 h-full w-px bg-[#8bc9a5]" />
        <span className="relative z-10 grid h-6 w-6 place-items-center rounded-full border border-[#b9dec7] bg-white">
          <MealIcon type={meal.iconType} />
        </span>
        <span className="mt-1 text-[10px] font-extrabold leading-none text-[#1d2922]">{meal.time}</span>
        <span className="mt-1 text-[8px] font-bold uppercase leading-[1.05] text-[#5f6f65]">{meal.mealType}</span>
      </div>

      <div className="flex items-center gap-2 border-r border-[#edf1ed] px-2">
        <img src={meal.image} alt={meal.title} className="h-[66px] w-[74px] shrink-0 rounded-md object-cover" />
        <div className="min-w-0">
          <h3 className="text-[11px] font-extrabold leading-[1.15] text-[#1a2720]">{meal.title}</h3>
          <span className="mt-1 inline-block rounded bg-[#dff7e7] px-1.5 py-0.5 text-[10px] font-extrabold text-[#168347]">
            {meal.calories} kcal
          </span>
        </div>
      </div>

      <div className="border-r border-[#edf1ed] px-2 py-2">
        <div className="mb-1 text-[8px] font-extrabold uppercase tracking-wide text-[#26352d]">
          Nutrition <span className="font-medium normal-case">(Per Serving)</span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {[
            ["Protein", meal.nutrition.protein],
            ["Fat", meal.nutrition.fat],
            ["Carbs", meal.nutrition.carbs],
            ["Fibre", meal.nutrition.fibre],
            ["Net Carbs", meal.nutrition.netCarbs],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <div className="text-[7px] leading-tight text-[#6b766f]">{label}</div>
              <div className="mt-1 text-[10px] font-extrabold text-[#1d2922]">{value}g</div>
            </div>
          ))}
        </div>
      </div>

      <div className="px-2 py-1.5">
        <div className="grid grid-cols-[1fr_28px_26px_42px] border-b border-[#e6ece7] pb-0.5 text-[7px] font-extrabold uppercase text-[#4f5d54]">
          <span>Product</span><span>Qty</span><span>Unit</span><span className="text-right">Price</span>
        </div>
        <div className="pt-0.5">
          {meal.products.slice(0, 4).map((product) => (
            <div key={product.id} className="grid grid-cols-[1fr_28px_26px_42px] text-[7px] leading-[1.55] text-[#26352d]">
              <span className="truncate pr-1">{product.name}</span>
              <span>{product.qty}</span>
              <span>{product.unit}</span>
              <span className="truncate text-right font-semibold">
                {product.availableForCart ? formatPrice(product.price) : "—"}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center border-l border-[#edf1ed] p-1.5">
        <button
          type="button"
          onClick={onAdd}
          disabled={!available || pending || isAdded}
          className="flex h-[64px] w-full flex-col items-center justify-center rounded-md border border-[#72bd94] bg-[#f4fbf6] px-1 text-center text-[#147841] disabled:cursor-not-allowed disabled:opacity-55"
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          <span className="mt-0.5 text-[8px] font-extrabold leading-[1.05]">
            {isAdded ? "Added" : available ? `Add ${action} Bundle` : "Unavailable"}
          </span>
          <span className="mt-1 text-[9px] font-extrabold">{formatPrice(meal.bundlePrice)}</span>
        </button>
      </div>
    </div>
  );
}

function NutritionRail({ plan }: { plan: DietaryPlanData }) {
  const entries = Object.entries(plan.nutritionDashboard) as Array<
    [keyof DietaryPlanData["nutritionDashboard"], DietaryPlanData["nutritionDashboard"][keyof DietaryPlanData["nutritionDashboard"]]]
  >;
  return (
    <section className="overflow-hidden rounded-lg border border-[#dce6dd] bg-white shadow-[0_1px_4px_rgba(28,65,44,.06)]">
      <h2 className="border-b border-[#e4ebe5] bg-[#f8fbf8] px-3 py-2 text-[10px] font-extrabold uppercase tracking-wide text-[#217143]">
        Daily Nutrition Dashboard
      </h2>
      <div className="divide-y divide-[#e7ede8]">
        {entries.map(([key, item]) => {
          const style = nutrientStyles[key];
          const Icon = style.icon;
          const suffix = key === "calories" ? " kcal" : key === "waterIntake" ? ` ${(item as any).unit}` : "g";
          return (
            <div key={key} className="px-3 py-[9px]">
              <div className="flex items-center gap-2">
                <Icon className="h-5 w-5 shrink-0" style={{ color: style.color }} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between text-[8px]">
                    <span className="font-extrabold text-[#26342c]">{nutrientLabels[key]}</span>
                    <span className="font-extrabold text-[#26342c]">
                      {item.current.toLocaleString()} <span className="font-medium text-[#849087]">/ {item.target.toLocaleString()}{suffix}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: style.track }}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(item.percentage, 100)}%`, background: style.color }} />
                  </div>
                  <div className="mt-0.5 text-right text-[9px] font-extrabold" style={{ color: style.color }}>{item.percentage}%</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PurchaseCard({
  plan,
  formatPrice,
  pending,
  onBuy,
}: {
  plan: DietaryPlanData;
  formatPrice: (value: number) => string;
  pending: boolean;
  onBuy: () => void;
}) {
  const availableCount = plan.meals.flatMap((meal) => meal.products).filter((product) => product.availableForCart).length;
  return (
    <section className="rounded-lg border border-[#72bd94] bg-white p-3 shadow-[0_1px_5px_rgba(24,95,54,.08)]">
      <div className="flex items-center justify-between">
        <h2 className="text-[10px] font-extrabold uppercase text-[#28784a]">Complete {plan.subcategory.replace("-", " ")} Plan</h2>
        <span className="rounded bg-[#21864e] px-2 py-1 text-[8px] font-extrabold text-white">Best Value</span>
      </div>
      <div className="mt-3 flex items-center justify-between border-y border-[#e2e9e3] py-2 text-[8px] font-semibold text-[#56635a]">
        <span>♨ {plan.meals.length} Meals</span>
        <span>🛒 {availableCount} Products</span>
        <span><ShieldCheck className="mr-0.5 inline h-3 w-3" /> Farm Fresh</span>
      </div>
      <div className="space-y-1.5 py-3 text-[8px]">
        <div className="flex justify-between"><span>Total Products Cost</span><strong>{formatPrice(plan.pricing.totalProductsCost)}</strong></div>
        <div className="flex justify-between"><span>Diet Plan Service Fee</span><strong>{plan.pricing.dietPlanServiceFee ? formatPrice(plan.pricing.dietPlanServiceFee) : "FREE"}</strong></div>
        <div className="flex justify-between"><span>Delivery Charges</span><strong className="text-[#178347]">{plan.pricing.deliveryCharges ? formatPrice(plan.pricing.deliveryCharges) : "FREE"}</strong></div>
      </div>
      <div className="flex items-center justify-between border-t border-[#dfe7e0] py-3">
        <span className="text-[9px] font-extrabold uppercase">Total Amount</span>
        <strong className="text-xl leading-none text-[#16231b]">{formatPrice(plan.pricing.totalAmount)}</strong>
      </div>
      <button type="button" disabled={pending || availableCount === 0} onClick={onBuy} className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#169447] text-[10px] font-extrabold uppercase text-white shadow-sm disabled:opacity-50">
        <ShoppingCart className="h-4 w-4" /> Buy Complete Day Plan
      </button>
      <p className="mt-2 text-center text-[7px] font-semibold text-[#7b897f]"><ShieldCheck className="mr-1 inline h-3 w-3 text-[#3da167]" />Secure Payment · 7-Day Money Back Guarantee</p>
    </section>
  );
}

function BottomSummary({ plan }: { plan: DietaryPlanData }) {
  return (
    <div className="grid min-h-[91px] grid-cols-[1fr_1.35fr_1fr] divide-x divide-[#e2e9e3] rounded-lg border border-[#dce6dd] bg-white">
      <section className="px-4 py-2">
        <h3 className="text-center text-[9px] font-extrabold uppercase">Complete Day Meal Summary</h3>
        <div className="mt-1 flex items-center justify-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-full border-[7px] border-[#7356d8] text-center">
            <span className="text-[11px] font-extrabold leading-none">{plan.totalCalories.toLocaleString()}<small className="block text-[7px] font-medium">kcal</small></span>
          </div>
          <div className="space-y-1 text-[8px]">
            <div><i className="mr-1 inline-block h-2 w-2 rounded-full bg-green-500" />Protein <strong>{plan.macronutrientBreakdown.protein.grams}g</strong></div>
            <div><i className="mr-1 inline-block h-2 w-2 rounded-full bg-violet-500" />Fat <strong>{plan.macronutrientBreakdown.fat.grams}g</strong></div>
            <div><i className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />Carbs <strong>{plan.macronutrientBreakdown.carbs.grams}g</strong></div>
          </div>
        </div>
      </section>
      <section className="px-5 py-2">
        <h3 className="text-[9px] font-extrabold uppercase">Macronutrient Breakdown</h3>
        <div className="mt-3 grid grid-cols-3 gap-4">
          {[
            ["Protein", plan.macronutrientBreakdown.protein, "#16a34a"],
            ["Fat", plan.macronutrientBreakdown.fat, "#a855f7"],
            ["Carbs", plan.macronutrientBreakdown.carbs, "#eab308"],
          ].map(([label, value, color]: any) => (
            <div key={label} className="text-[8px]">
              <strong style={{ color }}>{label}</strong><div>{value.grams}g</div>
              <div className="mt-1 flex items-center gap-2"><div className="h-1.5 flex-1 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${value.percentage}%`, background: color }} /></div><span>{value.percentage}%</span></div>
            </div>
          ))}
        </div>
      </section>
      <section className="px-4 py-2">
        <h3 className="text-center text-[9px] font-extrabold uppercase">Additional Nutrients</h3>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          {Object.entries(plan.additionalNutrients).map(([label, value]) => (
            <div key={label}><Leaf className="mx-auto h-4 w-4 text-[#53a276]" /><div className="text-[7px] capitalize text-[#718077]">{label}</div><strong className="text-[8px]">{value}</strong></div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function DietaryReferencePlan(props: Props) {
  const { plan } = props;
  return (
    <div className="mx-auto w-full max-w-[1280px] overflow-x-auto bg-[#f6f8f5] px-3 pb-3 pt-2 text-[#1c2921]">
      <div className="grid min-w-[960px] grid-cols-[minmax(0,3fr)_minmax(246px,1fr)] gap-2.5">
        <div>
          <section className="flex h-[105px] overflow-hidden rounded-lg border border-[#dce6dd] bg-white shadow-[0_1px_4px_rgba(28,65,44,.06)]">
            <div className="flex min-w-0 flex-1 gap-3 p-3">
              <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full border border-[#d4e3d7] bg-white text-center">
                <div><Leaf className="mx-auto h-5 w-5 text-[#2a9554]" /><strong className="block max-w-14 text-[8px] uppercase leading-tight">{plan.seller.name}</strong></div>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-[15px] font-extrabold">{plan.seller.name}</h1>
                  {plan.seller.verified && <span className="flex items-center gap-1 rounded bg-[#ddf5e5] px-2 py-1 text-[8px] font-extrabold text-[#1c864b]"><Check className="h-3 w-3" /> Verified Seller</span>}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[8px] font-semibold text-[#4e5b53]">
                  <span className="text-amber-500"><Star className="mr-0.5 inline h-3 w-3 fill-current" />{plan.seller.rating} ({plan.seller.reviewCount} Reviews)</span><span>|</span><span>{plan.seller.activeDietPlans} Active Diet Plans</span><span>|</span><span>{plan.seller.ordersDelivered.toLocaleString()} Orders Delivered</span>
                </div>
                <div className="mt-2 flex gap-3 text-[8px] font-semibold text-[#415047]">{plan.seller.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
                <p className="mt-2 line-clamp-2 text-[8px] leading-relaxed text-[#536158]">{plan.seller.bio}</p>
              </div>
            </div>
            <img src={plan.seller.farmerPhoto} alt={plan.seller.name} className="h-full w-[144px] shrink-0 object-cover" />
            <div className="flex w-[105px] shrink-0 flex-col justify-center gap-2 px-2">
              <button onClick={props.onViewStore} className="h-8 rounded border border-[#4aa873] bg-white text-[8px] font-extrabold text-[#256f46]">View Store</button>
              <button onClick={props.onFollow} className="h-8 rounded bg-[#168544] text-[8px] font-extrabold text-white">{props.isFollowing ? "Following" : "Follow Seller"}</button>
            </div>
          </section>

          <div className="mt-2 overflow-hidden rounded-lg border border-[#dce6dd]">
            <div className="flex h-[35px] items-center justify-between border-b border-[#dce6dd] bg-white px-3">
              <div className="flex items-center gap-2"><h2 className="text-[13px] font-extrabold">{plan.title}</h2><span className="rounded bg-[#ddf5e5] px-2 py-0.5 text-[8px] font-extrabold text-[#23804b]">{plan.totalCalories.toLocaleString()} kcal</span></div>
              <div className="flex gap-5 text-[8px] font-bold text-[#315d45]"><button onClick={props.onShare}><Share2 className="mr-1 inline h-3 w-3" />Share Plan</button><button onClick={props.onDownload}><Download className="mr-1 inline h-3 w-3" />Download Plan</button></div>
            </div>
            {plan.meals.map((meal) => <MealRow key={meal.id} meal={meal} formatPrice={props.formatPrice} isAdded={props.addedBundles.has(meal.id)} pending={props.bundlePending} onAdd={() => props.onAddBundle(meal)} />)}
          </div>
          <div className="mt-2"><BottomSummary plan={plan} /></div>
        </div>
        <aside className="space-y-2.5">
          <NutritionRail plan={plan} />
          <PurchaseCard plan={plan} formatPrice={props.formatPrice} pending={props.planPending} onBuy={props.onBuyPlan} />
        </aside>
      </div>
    </div>
  );
}