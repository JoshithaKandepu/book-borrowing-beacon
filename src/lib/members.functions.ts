import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Synthetic email domain for roll-number logins. */
export const MEMBER_EMAIL_DOMAIN = "roll.shelfmark.local";

export function rollToEmail(roll: string) {
  return `${roll.trim().toLowerCase()}@${MEMBER_EMAIL_DOMAIN}`;
}

export function loginIdFromSyntheticEmail(email: string | null | undefined) {
  const normalizedEmail = email?.trim().toLowerCase();
  const suffix = `@${MEMBER_EMAIL_DOMAIN}`;
  if (!normalizedEmail?.endsWith(suffix)) return null;

  const loginId = normalizedEmail.slice(0, -suffix.length);
  return /^[a-z0-9-]{2,30}$/.test(loginId) ? loginId.toUpperCase() : null;
}

const addMemberSchema = z.object({
  fullName: z.string().trim().min(1, "Name is required").max(100),
  roll: z
    .string()
    .trim()
    .min(2, "Roll number is required")
    .max(30)
    .regex(/^[A-Za-z0-9-]+$/, "Letters, numbers and hyphens only"),
  className: z.string().trim().max(40).optional(),
  memberType: z.enum(["student", "staff"]).default("student"),
  password: z.string().min(8, "At least 8 characters").max(72),
});

export const addMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => addMemberSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { data: isLib } = await context.supabase.rpc("is_librarian");
    if (!isLib) throw new Error("Only librarians can add members");

    const roll = data.roll.toUpperCase();
    const email = rollToEmail(roll);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName },
    });
    if (createErr) {
      if (createErr.message.toLowerCase().includes("already")) {
        throw new Error(`Roll number ${roll} is already registered`);
      }
      throw new Error(createErr.message);
    }

    const { error: profileErr } = await context.supabase
      .from("profiles")
      .update({
        member_code: roll,
        member_type: data.memberType,
        class_name: data.className || null,
        full_name: data.fullName,
        email: null,
      })
      .eq("id", created.user.id);
    if (profileErr) throw new Error(profileErr.message);

    return { id: created.user.id, memberCode: roll };
  });

export const syncMemberLoginIds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isLibrarian, error: roleError } = await context.supabase.rpc("is_librarian");
    if (roleError || !isLibrarian) throw new Error("Only librarians can sync sign-in IDs");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const profiles: Array<{ id: string; member_code: string }> = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await context.supabase
        .from("profiles")
        .select("id, member_code")
        .order("id")
        .range(offset, offset + 999);
      if (error) throw new Error(error.message);
      profiles.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }

    const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
    const codeOwners = new Map(profiles.map((profile) => [profile.member_code.toUpperCase(), profile.id]));
    const loginIds = new Map<string, string>();
    let updated = 0;
    let conflicts = 0;

    for (let page = 1; ; page += 1) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error(error.message);

      for (const user of data.users) {
        const loginId = loginIdFromSyntheticEmail(user.email);
        const profile = profilesById.get(user.id);
        if (!loginId || !profile || profile.member_code.toUpperCase() === loginId) continue;

        const otherOwner = codeOwners.get(loginId);
        const plannedOwner = loginIds.get(loginId);
        if ((otherOwner && otherOwner !== user.id) || (plannedOwner && plannedOwner !== user.id)) {
          conflicts += 1;
          continue;
        }

        const { error: updateError } = await context.supabase
          .from("profiles")
          .update({ member_code: loginId })
          .eq("id", user.id);
        if (updateError) {
          if (updateError.code === "23505") {
            conflicts += 1;
            continue;
          }
          throw new Error(updateError.message);
        }

        codeOwners.delete(profile.member_code.toUpperCase());
        codeOwners.set(loginId, user.id);
        loginIds.set(loginId, user.id);
        updated += 1;
      }

      if (data.users.length < 1000) break;
    }

    return { updated, conflicts };
  });
