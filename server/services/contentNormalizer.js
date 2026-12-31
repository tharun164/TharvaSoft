export function normalizeContent(content) {
    if (typeof content !== "string") return "";
    let normalized = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
    normalized = normalized
        .replace(/^```(?:jsx|javascript|js|tsx|typescript|css|html)?\s*\n?/i, "")
        .replace(/\n```\s*$/, "");
    return normalized.trim();
}