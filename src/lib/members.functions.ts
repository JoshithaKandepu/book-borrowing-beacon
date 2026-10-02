import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Synthetic email domain for roll-number logins. */
export const MEMBER_EMAIL_DOMAIN = "roll.shelfmark.local";

export function rollToEmail(roll: string) {
  return `${roll.trim().toLowerCase()}@${MEMBER_EMAIL_DOMAIN}`;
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

    const { error: profileErr } = await supabaseAdmin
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
