"use client";

import { useEffect, useRef, useState } from "react";
import { compressPhoto } from "@/lib/compressPhoto";
import { MAX_GROUP_PHOTOS } from "@/lib/groupLimits";

export interface CreatedGroup {
    number: number;
    imageUrl: string;
    thumbUrl: string;
}

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

export default function NewGroupModal({
    onClose,
    onCreated,
}: {
    onClose: () => void;
    onCreated: (group: CreatedGroup, deleteToken: string) => void;
}) {
    const [photos, setPhotos] = useState<{ file: File; previewUrl: string }[]>([]);
    const [isDragging, setIsDragging] = useState(false);
    const [isPreparing, setIsPreparing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const dragDepthRef = useRef(0);
    const photosRef = useRef(photos);
    photosRef.current = photos;

    // Free preview blobs when the dialog goes away
    useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl)), []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !isSaving) onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose, isSaving]);

    const addFiles = async (incoming: File[]) => {
        const images = incoming.filter((f) => ALLOWED.includes(f.type));
        if (images.length === 0) return;
        const room = MAX_GROUP_PHOTOS - photos.length;
        if (room <= 0) {
            setError(`At most ${MAX_GROUP_PHOTOS} photos per group.`);
            return;
        }
        setError(images.length > room ? `At most ${MAX_GROUP_PHOTOS} photos — kept the first ${room}.` : null);
        setIsPreparing(true);
        const compressed = await Promise.all(images.slice(0, room).map(compressPhoto));
        setPhotos((prev) => [...prev, ...compressed.map((file) => ({ file, previewUrl: URL.createObjectURL(file) }))]);
        setIsPreparing(false);
    };

    const removePhoto = (previewUrl: string) => {
        URL.revokeObjectURL(previewUrl);
        setPhotos((prev) => prev.filter((p) => p.previewUrl !== previewUrl));
        setError(null);
    };

    const canSave = photos.length > 0 && !isSaving && !isPreparing;

    const save = async () => {
        if (!canSave) return;
        setIsSaving(true);
        setError(null);
        try {
            const form = new FormData();
            photos.forEach((p) => form.append("file", p.file));
            const res = await fetch("/api/groups", { method: "POST", body: form });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.group) throw new Error(data.error ?? "Could not create group");
            onCreated(data.group, data.deleteToken);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Could not create group");
            setIsSaving(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-6 animate-fade-in"
            onClick={() => { if (!isSaving) onClose(); }}
        >
            <div
                className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
                onClick={(e) => e.stopPropagation()}
            >
                <p className="text-[10px] tracking-widest uppercase text-[var(--text-muted)] mb-1">New reference group</p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed mb-5">
                    Add photos of one material, texture, or object — different angles and lighting help.
                    They&rsquo;re combined into a single collage that everyone can use by its number.
                </p>

                <label className="block text-[10px] tracking-widest uppercase text-[var(--text-muted)] mb-1.5">
                    Photos ({photos.length}/{MAX_GROUP_PHOTOS})
                </label>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }}
                />
                <div
                    onDragEnter={(e) => { e.preventDefault(); dragDepthRef.current++; setIsDragging(true); }}
                    onDragOver={(e) => e.preventDefault()}
                    onDragLeave={(e) => {
                        e.preventDefault();
                        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
                        if (dragDepthRef.current === 0) setIsDragging(false);
                    }}
                    onDrop={(e) => {
                        e.preventDefault();
                        dragDepthRef.current = 0;
                        setIsDragging(false);
                        addFiles(Array.from(e.dataTransfer.files ?? []));
                    }}
                    className={`rounded-xl border border-dashed p-3 transition-colors ${isDragging ? "border-black bg-black/5" : "border-[var(--border-hover)]"}`}
                >
                    {photos.length === 0 ? (
                        <button
                            onClick={() => fileInputRef.current?.click()}
                            className="flex h-24 w-full items-center justify-center text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                        >
                            {isDragging ? "Drop photos here" : "Click or drag & drop photos"}
                        </button>
                    ) : (
                        <div className="flex flex-wrap gap-1.5">
                            {photos.map(({ previewUrl }) => (
                                <div key={previewUrl} className="group relative">
                                    <img src={previewUrl} alt="" className="h-16 w-16 rounded-lg object-cover" />
                                    <button
                                        onClick={() => removePhoto(previewUrl)}
                                        disabled={isSaving}
                                        aria-label="Remove photo"
                                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black text-white opacity-0 transition-opacity group-hover:opacity-100"
                                    >
                                        <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                        </svg>
                                    </button>
                                </div>
                            ))}
                            {photos.length < MAX_GROUP_PHOTOS && (
                                <button
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isSaving}
                                    aria-label="Add more photos"
                                    className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-[var(--border-hover)] text-[var(--text-muted)] hover:border-black hover:text-[var(--text)]"
                                >
                                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
                                    </svg>
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {error && <p className="mt-3 text-xs text-[var(--danger)]">{error}</p>}

                <div className="mt-6 flex items-center justify-end gap-2">
                    <button
                        onClick={onClose}
                        disabled={isSaving}
                        className="rounded-lg px-4 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={save}
                        disabled={!canSave}
                        className="rounded-lg bg-black px-5 py-2 text-xs font-semibold text-white tracking-wide transition-opacity hover:opacity-70 disabled:opacity-20 disabled:cursor-not-allowed"
                    >
                        {isSaving ? "Creating…" : isPreparing ? "Preparing…" : "Create group"}
                    </button>
                </div>
            </div>
        </div>
    );
}
