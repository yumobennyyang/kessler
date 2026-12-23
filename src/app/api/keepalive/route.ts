import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Hit daily by Vercel Cron (vercel.json). Supabase pauses free projects after
// 7 days without activity; one tiny query a day keeps custom groups online.
export async function GET() {
    const sb = getSupabase();
    if (!sb) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
    const { count, error } = await sb.from("ref_groups").select("number", { count: "exact", head: true });
    if (error) {
        console.error("Keepalive error:", error.message);
        return NextResponse.json({ ok: false, error: error.message }, { status: 502 });
    }
    return NextResponse.json({ ok: true, groups: count ?? 0 });
}
