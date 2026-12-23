import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Building2, CircleAlert, CreditCard, LoaderCircle, MapPin, Package, RefreshCw, ShieldCheck, Truck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useActiveOrganisation } from "@/hooks/use-active-organisation";
import { apiRequest } from "@/lib/queryClient";

type Overview = {
  organisationId: string;
  regions: Array<{ id: string; name: string; code: string; countryCode: string; language?: string | null; timezone?: string | null; currency?: string | null }>;
  availableFilters: {
    countries: string[];
    currencies: string[];
    languages: string[];
    timezones: string[];
    paymentProviders: string[];
    shippingProviders: Array<{ provider: string; name: string; status: string; originCountries: string[]; destinationCountries: string[]; services: string[]; currencies: string[]; rateType: "indicative" }>;
  };
  summary: {
    sellers: number;
    products: number;
    verifiedSellers: number;
    pendingVerification: number;
    buyers: number;
    orders: number;
    shippedOrDelivered: number;
    delivered: number;
    paidOrders: number;
    paymentAttention: number;
  };
  orderValues: Array<{ currency: string; orderCount: number; totalMinor: string }>;
  orderStatuses: Array<{ status: string; count: number }>;
  paymentStatuses: Array<{ status: string; count: number }>;
  taxStatuses: Array<{ status: string; count: number }>;
  taxCoverage: Array<{ country: string; status: string; reason: string; source: string }>;
  providers: Array<{
    provider: string;
    status: string;
    supportedBuyerCountries: string[];
    supportedSellerCountries: string[];
    supportedCurrencies: string[];
    supportedPaymentMethods: string[];
    crossBorderApproved: boolean;
    coverageVerifiedAt: string | null;
    updatedAt: string;
    source: string;
  }>;
  shippingProviders: Array<{ provider: string; name: string; status: string; originCountries: string[]; destinationCountries: string[]; services: string[]; currencies: string[]; rateType: "indicative"; unavailableReason?: string }>;
  activity: Array<{ kind: string; id: string; label: string; status: string; occurredAt: string; source: string; currency: string | null }>;
  sourceStatuses: Array<{ source: string; status: string }>;
  generatedAt: string;
};

function StatusBadge({ value }: { value: string }) {
  const positive = ["available", "verified", "active"].includes(value);
  return <Badge variant={positive ? "default" : "outline"} className={positive ? "bg-emerald-700" : "border-amber-300 text-amber-800"}>{value.replaceAll("_", " ")}</Badge>;
}

function FilterSelect({ label, value, options, onChange, allLabel = "All" }: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  allLabel?: string;
}) {
  return <label className="min-w-[145px] flex-1 space-y-1 text-xs font-semibold text-muted-foreground">
    {label}
    <Select value={value || "all"} onValueChange={(next) => onChange(next === "all" ? "" : next)}>
      <SelectTrigger className="h-9 bg-white text-sm text-foreground"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{allLabel}</SelectItem>
        {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  </label>;
}

export function OrganisationControlCentreDashboard() {
  const access = useActiveOrganisation();
  const [country, setCountry] = useState("");
  const [regionId, setRegionId] = useState("");
  const [currency, setCurrency] = useState("");
  const [language, setLanguage] = useState("");
  const [timezone, setTimezone] = useState("");
  const [provider, setProvider] = useState("");
  const active = access.activeOrganisation;
  useEffect(() => {
    setCountry("");
    setRegionId("");
    setCurrency("");
    setLanguage("");
    setTimezone("");
    setProvider("");
  }, [active?.organisation.id]);
  const endpoint = useMemo(() => {
    if (!active) return null;
    const query = new URLSearchParams({ organisationId: active.organisation.id });
    for (const [key, value] of Object.entries({ country, regionId, currency, language, timezone, provider })) {
      if (value) query.set(key, value);
    }
    return `/api/organisation/control-centre/overview?${query.toString()}`;
  }, [active, country, regionId, currency, language, timezone, provider]);
  const overview = useQuery<Overview>({
    queryKey: [endpoint],
    queryFn: async () => {
      const response = await apiRequest("GET", endpoint!);
      return response.json();
    },
    enabled: Boolean(endpoint && active?.permissions.includes("dashboard.view")),
    retry: false,
  });
  const regions = active?.assignedRegions ?? [];
  const regionOptions = regions.filter((region) => !country || region.countryCode === country);
  const data = overview.data;
  const numberCards = [
    { title: "Active sellers", value: data?.summary.sellers ?? 0, icon: Users },
    { title: "Listings", value: data?.summary.products ?? 0, icon: Package },
    { title: "Verified sellers", value: data?.summary.verifiedSellers ?? 0, icon: ShieldCheck },
    { title: "Buyers reached", value: data?.summary.buyers ?? 0, icon: Building2 },
    { title: "Orders", value: data?.summary.orders ?? 0, icon: CreditCard },
    { title: "Shipped or delivered", value: data?.summary.shippedOrDelivered ?? 0, icon: Truck },
  ];

  if (access.isLoading) return <Card><CardContent className="flex min-h-48 items-center justify-center gap-2"><LoaderCircle className="h-4 w-4 animate-spin" />Loading organization access…</CardContent></Card>;
  if (access.isError) return <Card><CardContent className="p-6 text-sm text-destructive">Organization access could not be verified. Reload and try again.</CardContent></Card>;
  if (access.organisations.length === 0) return <Card><CardContent className="p-6 text-sm">No active organization membership with dashboard access was found.</CardContent></Card>;
  if (active && !active.permissions.includes("dashboard.view")) return <Card><CardContent className="p-6 text-sm">Your organization membership does not grant dashboard viewing. Assigned regional seller requests remain available below when your role permits review.</CardContent></Card>;

  return <div className="space-y-5">
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2"><Building2 className="h-5 w-5 text-emerald-700" />Organization Control Centre</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">Live records are restricted to your active organization membership and assigned regions.</p>
          </div>
          {active && <div className="min-w-[210px]">
            <Select value={active.organisation.id} onValueChange={access.setActiveOrganisation}>
              <SelectTrigger aria-label="Active organization"><SelectValue /></SelectTrigger>
              <SelectContent>{access.organisations.map((item) => <SelectItem key={item.organisation.id} value={item.organisation.id}>{item.organisation.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>}
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <FilterSelect label="Country" value={country} options={regions.map((r) => ({ value: r.countryCode, label: r.countryCode })).filter((option, index, all) => all.findIndex((entry) => entry.value === option.value) === index)} onChange={(value) => { setCountry(value); setRegionId(""); }} />
          <FilterSelect label="Assigned region" value={regionId} options={regionOptions.map((r) => ({ value: r.id, label: r.name }))} onChange={setRegionId} />
          <FilterSelect label="Order currency" value={currency} options={(data?.availableFilters.currencies ?? []).map((value) => ({ value, label: value }))} onChange={setCurrency} />
          <FilterSelect label="Language" value={language} options={(data?.availableFilters.languages ?? []).map((value) => ({ value, label: value }))} onChange={setLanguage} />
          <FilterSelect label="Timezone" value={timezone} options={(data?.availableFilters.timezones ?? []).map((value) => ({ value, label: value }))} onChange={setTimezone} />
          <FilterSelect label="Provider coverage" value={provider} options={[...(data?.availableFilters.paymentProviders ?? []), ...(data?.availableFilters.shippingProviders ?? []).map((item) => item.provider)].filter((value, index, all) => all.indexOf(value) === index).map((value) => ({ value, label: value }))} onChange={setProvider} />
        </div>
        {active && <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>Role: {active.role.name}</span>
          <span>·</span>
          <span>{regions.length} assigned region{regions.length === 1 ? "" : "s"}</span>
          <span>·</span>
          <span>Filters only narrow this organization’s assigned data.</span>
        </p>}
      </CardContent>
    </Card>

    {overview.isLoading ? <Card><CardContent className="flex min-h-48 items-center justify-center gap-2"><LoaderCircle className="h-4 w-4 animate-spin" />Loading scoped operational data…</CardContent></Card>
      : overview.isError ? <Card><CardContent className="flex flex-col items-center gap-3 p-8 text-center"><CircleAlert className="h-6 w-6 text-amber-700" /><p className="text-sm">The organization data could not be loaded for this selection.</p><Button variant="outline" size="sm" onClick={() => overview.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button></CardContent></Card>
      : data && <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {numberCards.map(({ title, value, icon: Icon }) => <Card key={title}><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs font-semibold text-muted-foreground">{title}</p><p className="mt-1 text-2xl font-black">{value.toLocaleString()}</p></div><Icon className="h-5 w-5 text-emerald-700" /></CardContent></Card>)}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Payments and tax status</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div><p className="mb-2 text-xs font-bold uppercase text-muted-foreground">Order payment states</p><div className="flex flex-wrap gap-2">{data.paymentStatuses.map((item) => <Badge key={item.status} variant="outline">{item.status}: {item.count}</Badge>)}</div></div>
              <div><p className="mb-2 text-xs font-bold uppercase text-muted-foreground">Tax configuration outcomes</p><div className="flex flex-wrap gap-2">{data.taxStatuses.map((item) => <Badge key={item.status} variant="outline">{item.status}: {item.count}</Badge>)}</div></div>
              <div><p className="mb-2 text-xs font-bold uppercase text-muted-foreground">Destination tax policy</p><div className="space-y-1">{data.taxCoverage.map((item) => <div key={item.country} className="flex flex-wrap items-center gap-2 text-sm"><strong>{item.country}</strong><StatusBadge value={item.status} /><span className="text-xs text-muted-foreground">{item.reason} · {item.source}</span></div>)}</div></div>
              <div><p className="mb-2 text-xs font-bold uppercase text-muted-foreground">Recorded order values</p><div className="space-y-1">{data.orderValues.map((item) => <p key={item.currency} className="text-sm">{item.currency} · {item.orderCount} orders · {(Number(item.totalMinor) / 100).toLocaleString(undefined, { style: "currency", currency: item.currency })}</p>)}{data.orderValues.length === 0 && <p className="text-sm text-muted-foreground">No order values match these filters.</p>}</div></div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Provider coverage</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {data.shippingProviders.map((item) => <div key={item.provider} className="rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{item.name}</strong><StatusBadge value={item.status} /></div><p className="mt-1 text-xs text-muted-foreground">Countries: {item.originCountries.join(", ") || "not confirmed"} → {item.destinationCountries.join(", ") || "not confirmed"} · Services: {item.services.join(", ") || "not confirmed"} · Currency: {item.currencies.join(", ") || "not confirmed"}</p><p className="mt-1 text-xs text-muted-foreground">Rate status: indicative only; carrier confirmation is still required.</p></div>)}
              {data.providers.map((item) => <div key={item.provider} className="rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{item.provider}</strong><StatusBadge value={item.status} /></div><p className="mt-1 text-xs text-muted-foreground">Buyer countries: {item.supportedBuyerCountries.join(", ") || "none approved"} · Seller payout countries: {item.supportedSellerCountries.join(", ") || "none approved"}</p><p className="text-xs text-muted-foreground">Currencies: {item.supportedCurrencies.join(", ") || "none"} · Methods: {item.supportedPaymentMethods.join(", ") || "none"} · Cross-border: {item.crossBorderApproved ? "approved" : "not approved"}</p><p className="text-xs text-muted-foreground">Evidence: {item.coverageVerifiedAt ? new Date(item.coverageVerifiedAt).toLocaleString() : "not verified"} · Source: {item.source}</p></div>)}
              {data.shippingProviders.length === 0 && data.providers.length === 0 && <p className="text-sm text-muted-foreground">No provider capability records are configured.</p>}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">International operating context</CardTitle></CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.regions.map((region) => <div key={region.id} className="rounded-lg border p-3 text-sm"><strong>{region.name} · {region.countryCode}</strong><div className="mt-1 grid grid-cols-2 gap-1 text-xs text-muted-foreground"><span>Language: {region.language || "not configured"}</span><span>Timezone: {region.timezone || "not configured"}</span><span>Currency: {region.currency || "not configured"}</span><span>Region code: {region.code}</span></div></div>)}
            {data.regions.length === 0 && <p className="text-sm text-muted-foreground">No active assigned region matches these filters.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Activity className="h-4 w-4" />Recent organization activity</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {data.activity.map((item) => <div key={`${item.kind}-${item.id}`} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm"><Badge variant="outline">{item.kind}</Badge><span className="min-w-32 flex-1 font-medium">{item.label}</span><StatusBadge value={item.status} /><span className="text-xs text-muted-foreground">{new Date(item.occurredAt).toLocaleString()}</span><span className="text-xs text-muted-foreground">{item.source}</span></div>)}
            {data.activity.length === 0 && <p className="text-sm text-muted-foreground">No recent records are available for the selected assigned regions.</p>}
            <div className="flex flex-wrap gap-2 border-t pt-3">{data.sourceStatuses.map((source) => <span key={source.source} className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{source.source}: <StatusBadge value={source.status} /></span>)}</div>
            <p className="text-xs text-muted-foreground">Data generated {new Date(data.generatedAt).toLocaleString()}. Delivery activity reflects persisted order status; provider event tracking is not included here.</p>
          </CardContent>
        </Card>
      </>}
  </div>;
}
