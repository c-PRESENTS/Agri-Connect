import { createHash, randomBytes } from "crypto";
import { pool } from "../config/db";
import { sendSecurityLink } from "./security-notifications";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function listOrganisationMembers() {
  const [members, invitations, organisations, roles] = await Promise.all([
    pool.query(
      `SELECT m.id AS "membershipId",u.id AS "userId",u.email,
              COALESCE(NULLIF(u.name,''),concat_ws(' ',u.first_name,u.last_name),u.email) AS "displayName",
              m.status,o.id AS "organisationId",o.name AS "organisationName",
              r.id AS "roleId",r.code AS "roleCode",r.name AS "roleName",
              m.created_at AS "createdAt",m.accepted_at AS "acceptedAt"
         FROM organisation_memberships m
         JOIN organisations o ON o.id=m.organisation_id
         JOIN users u ON u.id=m.user_id
         JOIN admin_roles r ON r.id=m.role_id
        WHERE o.type='external' AND o.status='approved'
        ORDER BY o.name,u.email`,
    ),
    pool.query(
      `SELECT i.id,i.organisation_id AS "organisationId",o.name AS "organisationName",
              i.email,r.id AS "roleId",r.name AS "roleName",i.expires_at AS "expiresAt"
         FROM organisation_invitations i
         JOIN organisations o ON o.id=i.organisation_id
         JOIN admin_roles r ON r.id=i.role_id
        WHERE o.type='external' AND i.accepted_at IS NULL AND i.revoked_at IS NULL
          AND i.expires_at>now()
        ORDER BY i.created_at DESC`,
    ),
    pool.query(
      `SELECT id,name FROM organisations WHERE type='external' AND status='approved' ORDER BY name`,
    ),
    pool.query(
      `SELECT r.id AS "roleId",r.organisation_id AS "organisationId",o.name AS "organisationName",
              r.code,r.name
         FROM admin_roles r JOIN organisations o ON o.id=r.organisation_id
        WHERE r.scope='organisation' AND o.type='external' AND o.status='approved'
        ORDER BY o.name,r.name`,
    ),
  ]);
  return { members: members.rows, invitations: invitations.rows, organisations: organisations.rows, roles: roles.rows };
}

export async function inviteOrganisationMember(input: {
  organisationId: string;
  email: string;
  actorUserId: string;
  membershipId: string | null;
  requestId: string | null;
}) {
  const email = input.email.trim().toLowerCase();
  const rawToken = randomBytes(32).toString("base64url");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const organisation = await client.query(
      `SELECT id FROM organisations WHERE id=$1 AND type='external' AND status='approved' FOR UPDATE`,
      [input.organisationId],
    );
    if (!organisation.rowCount) throw new Error("ORGANISATION_NOT_APPROVED");
    const existingMember = await client.query(
      `SELECT 1 FROM organisation_memberships m JOIN users u ON u.id=m.user_id
        WHERE m.organisation_id=$1 AND lower(u.email)=$2 AND m.status IN ('active','invited','suspended')`,
      [input.organisationId, email],
    );
    if (existingMember.rowCount) throw new Error("ORGANISATION_MEMBER_EXISTS");
    const duplicateInvite = await client.query(
      `SELECT 1 FROM organisation_invitations WHERE organisation_id=$1 AND lower(email)=$2
        AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now()`,
      [input.organisationId, email],
    );
    if (duplicateInvite.rowCount) throw new Error("ORGANISATION_INVITATION_EXISTS");

    const role = await client.query(
      `INSERT INTO admin_roles(organisation_id,scope,code,name,description,is_system,is_super_admin)
       VALUES($1,'organisation','organisation_staff','Organisation Staff',
              'Scoped access for an invited organization staff member.',true,false)
       ON CONFLICT(organisation_id,scope,code) DO UPDATE SET updated_at=now()
       RETURNING id`,
      [input.organisationId],
    );
    await client.query(
      `INSERT INTO admin_role_permissions(role_id,permission_id)
       SELECT $1,id FROM admin_permissions WHERE code='dashboard.view'
       ON CONFLICT DO NOTHING`,
      [role.rows[0].id],
    );
    const invitation = await client.query(
      `INSERT INTO organisation_invitations(organisation_id,email,role_id,token_hash,invited_by,expires_at)
       VALUES($1,$2,$3,$4,$5,now()+interval '48 hours')
       RETURNING id,email,role_id AS "roleId",expires_at AS "expiresAt"`,
      [input.organisationId, email, role.rows[0].id, hashToken(rawToken), input.actorUserId],
    );
    await client.query(
      `INSERT INTO admin_audit_events(organisation_id,actor_user_id,membership_id,action,permission_code,target_type,target_id,request_id,changes)
       VALUES($1,$2,$3,'admin.organisation_member_invited','employees.invite','organisation_invitation',$4,$5,$6::jsonb)`,
      [input.organisationId, input.actorUserId, input.membershipId, invitation.rows[0].id, input.requestId, JSON.stringify({ email, roleId: role.rows[0].id })],
    );
    await client.query("COMMIT");
    let delivery: "email" | "preview";
    try {
      delivery = await sendSecurityLink("invitation", email, rawToken);
    } catch {
      await pool.query("UPDATE organisation_invitations SET revoked_at=now() WHERE id=$1", [invitation.rows[0].id]);
      throw new Error("ORGANISATION_INVITATION_DELIVERY_FAILED");
    }
    if (process.env.NODE_ENV === "production" && delivery !== "email") {
      await pool.query("UPDATE organisation_invitations SET revoked_at=now() WHERE id=$1", [invitation.rows[0].id]);
      throw new Error("ORGANISATION_INVITATION_DELIVERY_FAILED");
    }
    return {
      invitation: invitation.rows[0],
      delivery,
      ...(process.env.NODE_ENV === "production" ? {} : { previewToken: rawToken }),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateOrganisationMember(input: {
  membershipId: string;
  status?: "active" | "deactivated";
  roleId?: string;
  reason: string;
  actorUserId: string;
  actorMembershipId: string | null;
  requestId: string | null;
}) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const targetResult = await client.query(
      `SELECT m.id,m.organisation_id,m.user_id,m.role_id,m.status
         FROM organisation_memberships m JOIN organisations o ON o.id=m.organisation_id
        WHERE m.id=$1 AND o.type='external' AND o.status='approved'
        FOR UPDATE OF m`,
      [input.membershipId],
    );
    const target = targetResult.rows[0];
    if (!target) throw new Error("ORGANISATION_MEMBER_NOT_FOUND");
    if (target.user_id === input.actorUserId && input.status === "deactivated") {
      throw new Error("ORGANISATION_SELF_DEACTIVATION_FORBIDDEN");
    }
    let nextRoleId = target.role_id as string;
    if (input.roleId) {
      const role = await client.query(
        `SELECT id FROM admin_roles WHERE id=$1 AND organisation_id=$2 AND scope='organisation' AND is_super_admin=false`,
        [input.roleId, target.organisation_id],
      );
      if (!role.rowCount) throw new Error("ORGANISATION_ROLE_NOT_FOUND");
      nextRoleId = input.roleId;
    }
    const nextStatus = input.status ?? target.status;
    await client.query(
      `UPDATE organisation_memberships SET role_id=$2,status=$3,
         deactivated_at=CASE WHEN $3::varchar='deactivated' THEN now() ELSE NULL END,
         updated_at=now() WHERE id=$1`,
      [input.membershipId, nextRoleId, nextStatus],
    );
    const revoked = input.status === "deactivated"
      ? await client.query(`DELETE FROM sessions WHERE sess->>'userId'=$1`, [target.user_id])
      : { rowCount: 0 };
    await client.query(
      `INSERT INTO admin_audit_events(organisation_id,actor_user_id,membership_id,action,permission_code,target_type,target_id,request_id,changes)
       VALUES($1,$2,$3,'admin.organisation_member_updated','employees.edit','organisation_membership',$4,$5,$6::jsonb)`,
      [
        target.organisation_id,
        input.actorUserId,
        input.actorMembershipId,
        input.membershipId,
        input.requestId,
        JSON.stringify({ fromStatus: target.status, toStatus: nextStatus, fromRoleId: target.role_id, toRoleId: nextRoleId, reason: input.reason, revokedSessions: revoked.rowCount ?? 0 }),
      ],
    );
    await client.query("COMMIT");
    return { membershipId: input.membershipId, userId: target.user_id, status: nextStatus, roleId: nextRoleId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
