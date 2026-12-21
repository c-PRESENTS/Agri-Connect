import { useQuery } from "@tanstack/react-query";

type CheckoutStatus = { enabled: boolean; message?: string };

export function useCheckoutAvailability() {
  return useQuery<CheckoutStatus>({
    queryKey: ["/api/checkout/status"],
    queryFn: async () => {
      const response = await fetch("/api/checkout/status", { credentials: "include" });
      if (!response.ok) throw new Error("Checkout availability could not be checked");
      return response.json() as Promise<CheckoutStatus>;
    },
    staleTime: 30_000,
    retry: 1,
  });
}
