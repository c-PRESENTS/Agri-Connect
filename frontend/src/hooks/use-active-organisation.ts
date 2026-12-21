import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getQueryFn } from "@/lib/queryClient";

export type ActiveOrganisationOption = {
  organisation: { id: string; name: string; slug: string };
  membership: { id: string; status: "active" };
  role: { id: string; code: string; name: string };
  permissions: string[];
  assignedRegions: Array<{
    id: string;
    name: string;
    code: string;
    countryCode: string;
    type: string;
    language: string | null;
    timezone: string | null;
    currency: string | null;
  }>;
};

export function useActiveOrganisation(enabled = true) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const query = useQuery<{ organisations: ActiveOrganisationOption[] }>({
    queryKey: ["/api/organisation/control-centre/access"],
    queryFn: getQueryFn({ on401: "throw" }),
    enabled,
    retry: false,
  });
  const organisations = query.data?.organisations ?? [];
  useEffect(() => {
    if (organisations.length > 0 && !organisations.some((item) => item.organisation.id === activeId)) {
      setActiveId(organisations[0].organisation.id);
    }
  }, [activeId, organisations]);
  const activeOrganisation = organisations.find((item) => item.organisation.id === activeId) ?? null;
  return {
    ...query,
    organisations,
    activeOrganisation,
    activeId: activeOrganisation?.organisation.id ?? null,
    setActiveOrganisation: setActiveId,
  };
}
