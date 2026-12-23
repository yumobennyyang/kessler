import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { getSupabase, GROUPS_BUCKET } from "@/lib/supabase";

// Only the browser that created a group holds its delete token (in localStorage).
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ number: string }> }) {
    const sb = getSupabase();
    if (!sb) return NextResponse.json({ error: "Custom groups aren't configured" }, { status: 500 });

    const number = parseInt((await params).number, 10);
    const token = request.headers.get("x-delete-token") ?? "";
    if (!Number.isInteger(number) || !token) {
        return NextResponse.json({ error: "Bad request" }, { status: 400 });
    }

    const { data: row, error } = await sb
        .from("ref_groups")
        .select("storage_prefix, delete_token_hash")
        .eq("number", number)
        .maybeSingle();
    if (error) return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const given = Buffer.from(createHash("sha256").update(token).digest("hex"));
    const stored = Buffer.from(row.delete_token_hash);
    if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
        return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    }

    const { error: delError } = await sb.from("ref_groups").delete().eq("number", number);
    if (delError) return NextResponse.json({ error: "Delete failed" }, { status: 500 });

    await sb.storage
        .from(GROUPS_BUCKET)
        .remove([`${row.storage_prefix}/collage.jpg`, `${row.storage_prefix}/thumb.jpg`]);

    return NextResponse.json({ ok: true });
}
