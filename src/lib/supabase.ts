// Server-only Supabase client. Uses the service role key, which bypasses RLS —
// never import this from a client component.
import { createClient, SupabaseClient } from "@supabase/supabase-js";

export const GROUPS_BUCKET = "ref-groups";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
    if (client) return client;
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    client = createClient(url, key, { auth: { persistSession: false } });
    return client;
}
