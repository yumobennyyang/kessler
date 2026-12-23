// Shared between the studio prompt editor (chip highlighting) and
// /api/studio/generate (prompt rewriting) so both agree on what counts
// as a reference mention.
//
// Matches a standalone 1–3 digit number, optionally prefixed with '#':
// "texture 4", "#12", "a world full of 108" — but not "8m", "v8", or "1234".
// A match only becomes a reference if that number is selected, so plain
// numbers in the prompt ("100 trees") stay text unless group 100 is picked.

export const REF_TOKEN_SOURCE = "(?<![\\w#])#?(\\d{1,3})(?!\\w)";

export function makeRefTokenRegex(): RegExp {
    return new RegExp(REF_TOKEN_SOURCE, "g");
}
