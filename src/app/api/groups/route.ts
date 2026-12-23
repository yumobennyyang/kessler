import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import { getSupabase, GROUPS_BUCKET } from "@/lib/supabase";
import { listGroups } from "@/lib/refGroups";
import { MAX_GROUP_PHOTOS } from "@/lib/groupLimits";

export const dynamic = "force-dynamic";

const MODEL_MAX_EDGE = 2048; // same as the built-in references (scripts/upload-refs2.mjs)
const THUMB_MAX_EDGE = 512;
const GAP = 16;

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

// Pack photos into justified rows on white — each row shares one height and spans
// the full width — so the model reads them as one tight collage of a single
// material/object, like the built-in references.
async function buildCollage(buffers: Buffer[]): Promise<Buffer> {
    const photos = await Promise.all(
        buffers.map(async (buf) => {
            const { data, info } = await sharp(buf).rotate().toBuffer({ resolveWithObject: true });
            return { data, aspect: info.width / info.height };
        })
    );

    if (photos.length === 1) {
        return sharp(photos[0].data)
            .resize(MODEL_MAX_EDGE, MODEL_MAX_EDGE, { fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 90 })
            .toBuffer();
    }

    // Split into near-even rows: 2 → 1 row, 3–4 → 2 rows, 5–8 → 3 rows
    const rowCount = Math.round(Math.sqrt(photos.length));
    const rows: typeof photos[] = [];
    for (let r = 0, i = 0; r < rowCount; r++) {
        const take = Math.ceil((photos.length - i) / (rowCount - r));
        rows.push(photos.slice(i, i + take));
        i += take;
    }

    const width = MODEL_MAX_EDGE;
    const composites: sharp.OverlayOptions[] = [];
    let top = GAP;
    for (const row of rows) {
        const inner = width - GAP * (row.length + 1);
        const height = Math.round(inner / row.reduce((sum, p) => sum + p.aspect, 0));
        let left = GAP;
        for (const [j, p] of row.entries()) {
            // Last photo absorbs rounding so the row ends exactly at the right margin
            const w = j === row.length - 1 ? width - GAP - left : Math.round(p.aspect * height);
            composites.push({
                input: await sharp(p.data).resize(w, height, { fit: "cover" }).toBuffer(),
                left,
                top,
            });
            left += w + GAP;
        }
        top += height + GAP;
    }

    const grid = await sharp({
        create: { width, height: top, channels: 3 as const, background: { r: 255, g: 255, b: 255 } },
    })
        .composite(composites)
        .png()
        .toBuffer();

    return sharp(grid)
        .resize(MODEL_MAX_EDGE, MODEL_MAX_EDGE, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 90 })
        .toBuffer();
}

export async function GET() {
    try {
        return NextResponse.json({ groups: await listGroups(), enabled: getSupabase() !== null });
    } catch (err) {
        console.error("List groups error:", err);
        return NextResponse.json({ error: "Could not load groups" }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    const sb = getSupabase();
    if (!sb) {
        return NextResponse.json({ error: "Custom groups aren't configured (missing Supabase env vars)" }, { status: 500 });
    }

    let formData: FormData;
    try {
        formData = await request.formData();
    } catch {
        return NextResponse.json({ error: "Upload too large — try fewer or smaller photos" }, { status: 413 });
    }

    const files = formData.getAll("file").filter((f): f is File => f instanceof File);

    if (files.length === 0 || files.length > MAX_GROUP_PHOTOS) {
        return NextResponse.json({ error: `Add between 1 and ${MAX_GROUP_PHOTOS} photos` }, { status: 400 });
    }
    if (files.some((f) => !ALLOWED.includes(f.type))) {
        return NextResponse.json({ error: "Only JPEG, PNG, and WebP images are allowed" }, { status: 400 });
    }

    const prefix = uuidv4();
    const imagePath = `${prefix}/collage.jpg`;
    const thumbPath = `${prefix}/thumb.jpg`;

    try {
        const buffers = await Promise.all(files.map(async (f) => Buffer.from(await f.arrayBuffer())));
        const collage = await buildCollage(buffers);
        const thumb = await sharp(collage)
            .resize(THUMB_MAX_EDGE, THUMB_MAX_EDGE, { fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 80 })
            .toBuffer();

        const bucket = sb.storage.from(GROUPS_BUCKET);
        for (const [path, body] of [[imagePath, collage], [thumbPath, thumb]] as const) {
            const { error } = await bucket.upload(path, body, { contentType: "image/jpeg", upsert: false });
            if (error) throw new Error(`storage: ${error.message}`);
        }

        const deleteToken = randomBytes(24).toString("base64url");
        const { data, error } = await sb
            .from("ref_groups")
            .insert({
                image_url: bucket.getPublicUrl(imagePath).data.publicUrl,
                thumb_url: bucket.getPublicUrl(thumbPath).data.publicUrl,
                storage_prefix: prefix,
                delete_token_hash: createHash("sha256").update(deleteToken).digest("hex"),
            })
            .select("number, image_url, thumb_url")
            .single();

        if (error || !data) {
            await bucket.remove([imagePath, thumbPath]);
            throw new Error(`db: ${error?.message ?? "no row returned"}`);
        }

        return NextResponse.json(
            {
                group: { number: data.number, imageUrl: data.image_url, thumbUrl: data.thumb_url },
                deleteToken,
            },
            { status: 201 }
        );
    } catch (err) {
        console.error("Create group error:", err);
        return NextResponse.json({ error: "Could not create group" }, { status: 500 });
    }
}
