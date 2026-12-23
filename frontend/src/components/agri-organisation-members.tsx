import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, RefreshCw, UserPlus } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type OrganisationData = {
  members: Array<{
    membershipId: string;
    userId: string;
    email: string;
    displayName: string;
    status: string;
    organisationId: string;
    organisationName: string;
    roleId: string;
    roleName: string;
  }>;
  invitations: Array<{
    id: string;
    organisationId: string;
    organisationName: string;
    email: string;
    roleName: string;
    expiresAt: string;
  }>;
  organisations: Array<{ id: string; name: string }>;
  roles: Array<{ roleId: string; organisationId: string; organisationName: string; name: string }>;
};

export function AgriOrganisationMembers() {
  const queryClient = useQueryClient();
  const [organisationId, setOrganisationId] = useState("");
  const [email, setEmail] = useState("");
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<Record<string, string>>({});
  const query = useQuery<OrganisationData>({ queryKey: ["/api/admin/organisation-members"] });
  const data = query.data;
  const invite = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/admin/organisation-members/invitations", { organisationId, email })).json() as Promise<{ previewToken?: string }>,
    onSuccess: async (result) => {
      setEmail("");
      setPreviewToken(result.previewToken ?? null);
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/organisation-members"] });
    },
  });
  const update = useMutation({
    mutationFn: async (input: { membershipId: string; roleId?: string; status?: "active" | "deactivated" }) =>
      apiRequest("PATCH", `/api/admin/organisation-members/${encodeURIComponent(input.membershipId)}`, {
        roleId: input.roleId,
        status: input.status,
        reason: input.status ? `Owner changed organization membership status to ${input.status}` : "Owner changed organization membership role",
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/organisation-members"] }),
  });
  const selectedOrganisation = useMemo(
    () => data?.organisations?.find((item) => item.id === organisationId),
    [data?.organisations, organisationId],
  );

  if (query.isLoading) return <p className="p-6 text-sm text-slate-500">Loading organization memberships…</p>;
  if (query.isError || !data) return (
    <Card><CardContent className="p-6">
      <p className="font-bold text-rose-700">Organization users could not be loaded.</p>
      <Button className="mt-3" variant="outline" onClick={() => query.refetch()}><RefreshCw className="mr-2 h-4 w-4" />Retry</Button>
    </CardContent></Card>
  );

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><UserPlus className="h-5 w-5" />Invite organization staff</CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => { event.preventDefault(); invite.mutate(); }}>
            <select required value={organisationId} onChange={(event) => setOrganisationId(event.target.value)} className="h-10 rounded-md border bg-white px-3 text-sm">
              <option value="">Select approved organization</option>
              {data.organisations.map((organisation) => <option key={organisation.id} value={organisation.id}>{organisation.name}</option>)}
            </select>
            <Input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Verified Replit account email" />
            <Button disabled={!organisationId || !email || invite.isPending}>Send invite</Button>
          </form>
          {selectedOrganisation && <p className="mt-2 text-xs text-slate-500">The invitation will grant only this organization’s staff role for {selectedOrganisation.name}.</p>}
          {invite.isSuccess && <div role="status" className="mt-3 space-y-2 text-sm text-emerald-700"><p>Invitation created. The recipient must sign in with the matching verified Replit account.</p>{previewToken && <div className="flex flex-wrap items-center gap-2"><code className="rounded bg-emerald-50 p-2 text-xs">{previewToken}</code><Button type="button" size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(previewToken)}>Copy development token</Button></div>}</div>}
          {invite.isError && <p role="alert" className="mt-3 text-sm text-rose-700">{invite.error.message}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><Building2 className="h-5 w-5" />Organization users and memberships</CardTitle></CardHeader>
        <CardContent className="p-0">
          {data.members.length === 0 ? <p className="p-6 text-sm text-slate-500">No members are linked to approved organizations yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead className="bg-slate-50 text-slate-600"><tr>
                  <th className="p-3">User</th><th className="p-3">User ID</th><th className="p-3">Organization</th>
                  <th className="p-3">Membership ID</th><th className="p-3">Role</th><th className="p-3">Status</th><th className="p-3">Actions</th>
                </tr></thead>
                <tbody>
                  {data.members.map((member) => {
                    const roleId = selectedRoles[member.membershipId] ?? member.roleId;
                    const options = data.roles.filter((role) => role.organisationId === member.organisationId);
                    return <tr key={member.membershipId} className="border-t align-top">
                      <td className="p-3"><b>{member.displayName}</b><span className="block text-slate-500">{member.email}</span></td>
                      <td className="p-3 font-mono">{member.userId}</td>
                      <td className="p-3">{member.organisationName}</td>
                      <td className="p-3 font-mono">{member.membershipId}</td>
                      <td className="p-3">
                        <select aria-label={`Role for ${member.email}`} value={roleId} onChange={(event) => setSelectedRoles((current) => ({ ...current, [member.membershipId]: event.target.value }))} className="h-9 rounded-md border bg-white px-2">
                          {options.map((role) => <option key={role.roleId} value={role.roleId}>{role.name}</option>)}
                        </select>
                      </td>
                      <td className="p-3 capitalize">{member.status.replaceAll("_", " ")}</td>
                      <td className="p-3">
                        <div className="flex gap-2">
                          {roleId !== member.roleId && <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ membershipId: member.membershipId, roleId })}>Save role</Button>}
                          <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ membershipId: member.membershipId, status: member.status === "active" ? "deactivated" : "active" })}>
                            {member.status === "active" ? "Deactivate" : "Reactivate"}
                          </Button>
                        </div>
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
          )}
          {update.isError && <p role="alert" className="p-4 text-sm text-rose-700">{update.error.message}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Pending invitations</CardTitle></CardHeader>
        <CardContent className="p-0">
          {data.invitations.length === 0 ? <p className="p-5 text-sm text-slate-500">No active invitations.</p> : data.invitations.map((invitation) => (
            <div key={invitation.id} className="flex flex-wrap justify-between gap-2 border-t p-4 text-sm">
              <span><b>{invitation.email}</b> · {invitation.organisationName} · {invitation.roleName}</span>
              <span className="text-slate-500">Expires {new Date(invitation.expiresAt).toLocaleDateString()}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
