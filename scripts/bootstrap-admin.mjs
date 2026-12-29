// Run once on your own computer: node --env-file=.env.local scripts/bootstrap-admin.mjs
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, SUPER_ADMIN_EMAIL: email } = process.env;
if (!url || !key || !email) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPER_ADMIN_EMAIL in .env.local.");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await supabase.rpc("bootstrap_super_admin", { p_email: email });
if (error) {
  console.error("Failed:", error.message);
  process.exit(1);
}
console.log({
  created: "Super Admin created. Sign in at /admin/login now and set up two-factor verification.",
  already_exists: "A Super Admin already exists. Nothing changed.",
  no_confirmed_account: "No confirmed account with that email. Register in the app first.",
}[data] ?? data);
if (data !== "created") process.exit(1);
