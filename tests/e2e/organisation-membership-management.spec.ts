/// <reference types="node" />
import { randomUUID } from "crypto";
import { expect, test } from "@playwright/test";

test("organization invitations bind the verified Replit user and audit scoped membership changes", async () => {
  test.skip(!process.env.DATABASE_URL, "DATABASE_URL is required for organization membership service verification");
  process.env.NODE_ENV = "test";
  const [{ pool }, members, security] = await Promise.all([
    import("../../backend/config/db"),
    import("../../backend/organisations/organisation-members-service"),
    import("../../backend/organisations/employee-security-service"),
  ]);
  const suffix = randomUUID();
  const ownerId = `org-owner-${suffix}`;
  const inviteeId = `org-invitee-${suffix}`;
  const otherOrgId = randomUUID();
  const orgId = randomUUID();
  const email = `org-invitee-${suffix}@example.invalid`;
  const slug = `org-members-${suffix}`;
  let inviteId = "";
  let membershipId = "";

  try {
    await pool.query(
      `INSERT INTO users(id,email,auth_method,role,name,profile_complete,account_status,email_verified_at)
       VALUES($1,$2,'replit','buyer','Organization Owner',true,'active',now()),
             ($3,$4,'replit','buyer','Invited Staff',true,'active',now())`,
      [ownerId, `${ownerId}@example.invalid`, inviteeId, email],
    );
    await pool.query(
      `INSERT INTO organisations(id,type,name,slug,status) VALUES($1,'external','Test Organization',$2,'approved'),($3,'external','Other Test Organization',$4,'approved')`,
      [orgId, slug, otherOrgId, `${slug}-other`],
    );

    const created = await members.inviteOrganisationMember({
      organisationId: orgId,
      email,
      actorUserId: ownerId,
      membershipId: null,
      requestId: `org-membership-test-${suffix}`,
    });
    inviteId = created.invitation.id;
    expect(created.delivery).toBe("preview");
    expect(created.previewToken).toBeTruthy();

    await expect(security.acceptEmployeeInvitation(created.previewToken!, ownerId))
      .rejects.toMatchObject({ code: "INVITATION_ACCOUNT_MISMATCH" });
    const accepted = await security.acceptEmployeeInvitation(created.previewToken!, inviteeId);
    membershipId = accepted.id;
    expect(accepted.userId).toBe(inviteeId);

    const roles = await pool.query(
      `INSERT INTO admin_roles(organisation_id,scope,code,name,description,is_system,is_super_admin)
       VALUES($1,'organisation','test_staff_role','Test Staff Role','Test-only organization role.',false,false)
       RETURNING id`,
      [orgId],
    );
    const otherRole = await pool.query(
      `INSERT INTO admin_roles(organisation_id,scope,code,name,description,is_system,is_super_admin)
       VALUES($1,'organisation','other_test_role','Other Organization Role','Role belongs to another organization.',false,false)
       RETURNING id`,
      [otherOrgId],
    );
    await expect(members.updateOrganisationMember({
      membershipId,
      roleId: otherRole.rows[0].id,
      reason: "Cross-organization role must be denied",
      actorUserId: ownerId,
      actorMembershipId: null,
      requestId: `org-membership-test-${suffix}`,
    })).rejects.toThrow("ORGANISATION_ROLE_NOT_FOUND");

    const updated = await members.updateOrganisationMember({
      membershipId,
      roleId: roles.rows[0].id,
      reason: "Assign organization-specific staff role",
      actorUserId: ownerId,
      actorMembershipId: null,
      requestId: `org-membership-test-${suffix}`,
    });
    expect(updated).toMatchObject({ membershipId, userId: inviteeId, status: "active", roleId: roles.rows[0].id });

    await pool.query(
      "INSERT INTO sessions(sid,sess,expire) VALUES($1,$2::jsonb,now()+interval '1 day')",
      [`org-membership-session-${suffix}`, JSON.stringify({ userId: inviteeId })],
    );
    const deactivated = await members.updateOrganisationMember({
      membershipId,
      status: "deactivated",
      reason: "End organization access",
      actorUserId: ownerId,
      actorMembershipId: null,
      requestId: `org-membership-test-${suffix}`,
    });
    expect(deactivated.status).toBe("deactivated");
    const remainingSessions = await pool.query("SELECT count(*)::int AS count FROM sessions WHERE sess->>'userId'=$1", [inviteeId]);
    expect(remainingSessions.rows[0].count).toBe(0);
    const audit = await pool.query(
      "SELECT action FROM admin_audit_events WHERE organisation_id=$1 ORDER BY action",
      [orgId],
    );
    expect(audit.rows.map((row: { action: string }) => row.action)).toEqual(expect.arrayContaining([
      "admin.organisation_member_invited",
      "admin.employee_invitation_accepted",
      "admin.organisation_member_updated",
    ]));
  } finally {
    await pool.query("DELETE FROM admin_audit_events WHERE organisation_id=ANY($1::text[])", [[orgId, otherOrgId]]).catch(() => undefined);
    await pool.query("DELETE FROM sessions WHERE sess->>'userId'=ANY($1::text[])", [[ownerId, inviteeId]]).catch(() => undefined);
    if (inviteId) await pool.query("DELETE FROM organisation_invitations WHERE id=$1", [inviteId]).catch(() => undefined);
    await pool.query("DELETE FROM organisation_memberships WHERE organisation_id=ANY($1::text[])", [[orgId, otherOrgId]]).catch(() => undefined);
    await pool.query("DELETE FROM admin_roles WHERE organisation_id=ANY($1::text[])", [[orgId, otherOrgId]]).catch(() => undefined);
    await pool.query("DELETE FROM organisations WHERE id=ANY($1::text[])", [[orgId, otherOrgId]]).catch(() => undefined);
    await pool.query("DELETE FROM users WHERE id=ANY($1::text[])", [[ownerId, inviteeId]]).catch(() => undefined);
  }
});

test("platform access is limited to the one configured, verified owner identity", async () => {
  test.skip(!process.env.DATABASE_URL, "DATABASE_URL is required for platform owner access verification");
  const [{ pool }, repository] = await Promise.all([
    import("../../backend/config/db"),
    import("../../backend/organisations/repository"),
  ]);
  const suffix = randomUUID();
  const ownerId = `owner-check-${suffix}`;
  const otherId = `other-admin-check-${suffix}`;
  const ownerEmail = `owner-check-${suffix}@example.invalid`;
  const otherEmail = `other-admin-check-${suffix}@example.invalid`;
  const previous = process.env.ORG_ADMIN_BOOTSTRAP_EMAILS;
  try {
    await pool.query(
      `INSERT INTO users(id,email,auth_method,role,name,profile_complete,account_status,email_verified_at)
       VALUES($1,$2,'replit','buyer','Configured Owner',true,'active',now()),
             ($3,$4,'replit','buyer','Unconfigured Admin',true,'active',now())`,
      [ownerId, ownerEmail, otherId, otherEmail],
    );
    await pool.query(
      `INSERT INTO organisation_memberships(organisation_id,user_id,role_id,status,accepted_at)
       VALUES('agriconnect-platform',$1,'role_platform_super_admin','active',now()),
             ('agriconnect-platform',$2,'role_platform_super_admin','active',now())`,
      [ownerId, otherId],
    );
    process.env.ORG_ADMIN_BOOTSTRAP_EMAILS = ownerEmail;
    expect((await repository.getPlatformAdminAccess(ownerId)).hasAccess).toBe(true);
    expect((await repository.getPlatformAdminAccess(otherId)).hasAccess).toBe(false);
    process.env.ORG_ADMIN_BOOTSTRAP_EMAILS = `${ownerEmail},${otherEmail}`;
    expect((await repository.getPlatformAdminAccess(ownerId)).hasAccess).toBe(false);
  } finally {
    if (previous === undefined) delete process.env.ORG_ADMIN_BOOTSTRAP_EMAILS;
    else process.env.ORG_ADMIN_BOOTSTRAP_EMAILS = previous;
    await pool.query(
      "DELETE FROM organisation_memberships WHERE organisation_id='agriconnect-platform' AND user_id=ANY($1::text[])",
      [[ownerId, otherId]],
    ).catch(() => undefined);
    await pool.query("DELETE FROM users WHERE id=ANY($1::text[])", [[ownerId, otherId]]).catch(() => undefined);
  }
});
