// Server-side access to user-created reference groups (Supabase table ref_groups).
import { getSupabase } from "@/lib/supabase";

export interface RefGroup {
    number: number;
    imageUrl: string;
    thumbUrl: string;
}

export async function listGroups(): Promise<RefGroup[]> {
    const sb = getSupabase();
    if (!sb) return [];
    const { data, error } = await sb
        .from("ref_groups")
        .select("number, image_url, thumb_url")
        .order("number", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({
        number: r.number,
        imageUrl: r.image_url,
        thumbUrl: r.thumb_url,
    }));
}

// Model-facing image URLs for the requested custom group numbers. Missing numbers are omitted.
export async function getGroupImageUrls(numbers: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    const sb = getSupabase();
    if (!sb || numbers.length === 0) return out;
    const { data, error } = await sb
        .from("ref_groups")
        .select("number, image_url")
        .in("number", numbers);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) out.set(r.number, r.image_url);
    return out;
}
