import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { apiRequest, getQueryFn } from "@/lib/queryClient";
import type { User, UpdateProfileInput } from "@shared/schema";

export function useAuth() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();

  const { data: user, isLoading } = useQuery<User | null>({
    queryKey: ["/api/auth/user"],
    queryFn: getQueryFn<User | null>({ on401: "returnNull" }),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const updateProfile = useMutation({
    mutationFn: async (updates: UpdateProfileInput) => {
      const res = await apiRequest("PATCH", "/api/auth/profile", updates);
      return res.json();
    },
    onSuccess: (data) => {
      if (!data.requiresMfa) queryClient.setQueryData(["/api/auth/user"], data);
    },
  });

  const completeProfile = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/auth/profile/complete", {});
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/auth/user"], data);
    },
  });

  const switchAccountMode = useMutation({
    mutationFn: async (mode: "buyer" | "seller") => {
      const res = await apiRequest("POST", "/api/auth/account-mode", { mode });
      return res.json() as Promise<User>;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/auth/user"], data);
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/seller"] });
      queryClient.invalidateQueries({ queryKey: ["/api/orders"] });
    },
  });

  const logout = async () => {
    await apiRequest("POST", "/api/auth/logout", {});
    queryClient.setQueryData(["/api/auth/user"], null);
    queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
    setLocation("/login");
  };

  return {
    user: user ?? null,
    isLoading,
    isAuthenticated: !!user,
    logout,
    updateProfile,
    completeProfile,
    switchAccountMode,
  };
}
