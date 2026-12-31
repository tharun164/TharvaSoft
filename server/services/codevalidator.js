import { normalizeContent } from "./contentNormalizer.js";

export function validateAndFixCode(code, filePath) {
    const warnings = [];
    let fixed = normalizeContent(code);
    if (!fixed) {
        warnings.push("Generated content was empty");
        return { code: fixed, warnings };
    }
    if (/\.(js|jsx|ts|tsx)$/.test(filePath)) {
        fixed = fixed.replace(/<((?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\b[^<>]*?)(?<!\/)>/gi, "<$1 />");
    }
    return { code: fixed, warnings };
}

export function validateRevisionContent(content, filePath) {
    return validateAndFixCode(content, filePath);
}