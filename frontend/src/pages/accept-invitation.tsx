import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { AgriConnectLogo } from "@/components/agri-connect-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiRequest } from "@/lib/queryClient";

export default function AcceptInvitationPage() {
  const token = new URLSearchParams(useSearch()).get("token") ?? "";
  const loginReturnTo = encodeURIComponent(`/accept-invitation?token=${token}`);
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
  const invitation = useQuery<{ invitation: { email: string; roleName: string; expiresAt: string } }>({
    queryKey: [`/api/auth/invitations/${encodeURIComponent(token)}`], enabled: !!token, retry: false,
  });
  const accept = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/auth/invitations/accept", {
      token,
    })).json(),
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50 to-lime-50 p-4" data-testid="accept-invitation-page">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <AgriConnectLogo className="mb-3 h-9 w-9 rounded-xl bg-emerald-50" />
          <CardTitle>Join the AgriConnect team</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!token || invitation.isError ? (
            <>
              <p className="font-bold">This invitation is invalid, expired, revoked, or already used.</p>
              <Button asChild variant="outline"><Link href="/login">Return to sign in</Link></Button>
            </>
          ) : invitation.isLoading ? (
            <p>Checking invitation…</p>
          ) : accept.isSuccess ? (
            <div className="space-y-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <p className="font-bold">Your organization membership is active.</p>
              <Button onClick={() => setLocation("/")}>Continue</Button>
            </div>
          ) : (
            <>
              <div className="rounded-xl border bg-muted/40 p-4">
                <p className="font-bold">{invitation.data?.invitation.email}</p>
                <p className="text-sm text-muted-foreground">
                  Role: {invitation.data?.invitation.roleName} · expires {new Date(invitation.data!.invitation.expiresAt).toLocaleString()}
                </p>
              </div>
              <p className="text-sm text-muted-foreground">
                Accept with the Replit account whose verified email matches this invitation. Invitations do not create a separate password account.
              </p>
              {isAuthenticated ? (
                <>
                  <p className="text-sm">Signed in as <b>{user?.email || "Replit account"}</b></p>
                  {accept.isError && <p className="text-sm text-destructive">{accept.error.message}</p>}
                  <Button className="w-full" disabled={accept.isPending} onClick={() => accept.mutate()}>Accept invitation</Button>
                </>
              ) : (
                <Button asChild className="w-full">
                  <Link href={`/login?returnTo=${loginReturnTo}`}>Sign in with Replit</Link>
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
