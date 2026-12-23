// Shared by the New Group dialog and /api/groups so both enforce the same limits.
export const MAX_GROUP_PHOTOS = 8; // 8 × ~500KB compressed photos stays under Vercel's 4.5MB body limit
