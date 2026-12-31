import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import pMap from "p-map";
import { FileCodeSchema, FilePlanSchema, RevisionResultSchema } from "./aiSchema.js";
import { buildFileCodeSystem, FILE_PLAN_SYSTEM, REVISE_SYSTEM } from "./prompts.js";
import { normalizeContent } from "./contentNormalizer.js";
import { validateAndFixCode, validateRevisionContent } from "./codevalidator.js";

const MODEL = process.env.OPENROUTER_MODEL || "openrouter/free";
const parsedConcurrency = parseInt(process.env.AI_MAX_CONCURRENCY || "6", 10);
const MAX_CONCURRENCY = Number.isFinite(parsedConcurrency) ? Math.max(1, parsedConcurrency) : 6;

const openrouter = createOpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
});
const model = openrouter(MODEL);

async function generateSingleFile(file, allFiles, prompt, alreadyGeneratedFiles) {
    const { object } = await generateObject({
        model,
        schema: FileCodeSchema,
        system: buildFileCodeSystem(allFiles, alreadyGeneratedFiles),
        prompt: `Project: ${prompt}\n\nWrite the complete code for ${file.path}\nPurpose: ${file.description}`,
        maxRetries: 2,
    });

    let code = normalizeContent(object.code);
    if (!code) throw new Error(`Generated code is empty for ${file.path}`);

    const validation = validateAndFixCode(code, file.path, { allPlannedFiles: allFiles });
    code = validation.code;
    if (validation.warnings.length) {
        console.log(`[Validator] ${file.path}: ${validation.warnings.join("; ")}`);
    }
    return { path: file.path, code };
}

export async function generateProject(prompt, callbacks) {
    const { object: plan } = await generateObject({
        model,
        schema: FilePlanSchema,
        system: FILE_PLAN_SYSTEM,
        prompt: `Plan a React website for: ${prompt}`,
        maxRetries: 2,
    });

    const normalizedPaths = new Set(plan.files.map((file) => file.path.startsWith("/") ? file.path : `/${file.path}`));
    if (!normalizedPaths.has("/App.js")) {
        plan.files.unshift({ path: "/App.js", description: "Main application entry point", exports: "default App", imports: ["/styles.css"] });
    }
    if (!normalizedPaths.has("/styles.css")) {
        plan.files.push({ path: "/styles.css", description: "Global CSS and application styles", exports: "", imports: [] });
    }
    plan.files = plan.files.map((file) => ({ ...file, path: file.path.startsWith("/") ? file.path : `/${file.path}` }));

    if (callbacks?.onPlan) await callbacks.onPlan(plan);

    const files = {};
    let pendingFiles = [...plan.files];
    const maxRetryRounds = 2;

    for (let round = 0; round <= maxRetryRounds; round++) {
        if (!pendingFiles.length) break;

        const results = await pMap(
            pendingFiles,
            async (file) => {
                try {
                    if (callbacks?.onFileStart) await callbacks.onFileStart(file.path);
                    const result = await generateSingleFile(file, plan.files, prompt, files);
                    if (callbacks?.onFileComplete) await callbacks.onFileComplete(file.path, result.code);
                    return { success: true, result };
                } catch (error) {
                    return { success: false, file, error };
                }
            },
            { concurrency: MAX_CONCURRENCY },
        );

        const failedFiles = [];
        for (const entry of results) {
            if (entry.success) {
                const path = entry.result.path.startsWith("/") ? entry.result.path : `/${entry.result.path}`;
                files[path] = entry.result.code;
            } else {
                console.warn(`[AI] File ${entry.file.path} failed in round ${round}: ${entry.error?.message || entry.error}`);
                failedFiles.push(entry.file);
            }
        }
        pendingFiles = failedFiles;
    }

    for (const file of pendingFiles) {
        const path = file.path.startsWith("/") ? file.path : `/${file.path}`;
        if (path.endsWith(".css")) {
            files[path] = `/* ${file.description} - generation failed */\n`;
        } else {
            files[path] = `import React from "react";\n\nexport default function Placeholder() {\n  return <div className="p-8 text-center text-zinc-400">Content generation failed. Please retry.</div>;\n}\n`;
        }
        if (callbacks?.onFileComplete) await callbacks.onFileComplete(path, files[path]);
    }

    if (!files["/App.js"]) throw new Error("AI did not generate /App.js entry point");
    return {
        files,
        name: plan.projectName || "Generated Project",
        description: plan.projectDescription || "A React website",
    };
}

export async function reviseProject(prompt, manifest, relevantFiles, recentMessages) {
    const context = ["## Current Project Manifest"];
    context.push(manifest.map((file) => `${file.path} (${file.hash}, ${file.size}B)`).join("\n"));
    context.push("## File Contents");
    for (const [path, content] of Object.entries(relevantFiles)) {
        context.push(`### ${path}\n${content}`);
    }
    if (recentMessages.length) {
        context.push("## Recent Conversation");
        context.push(recentMessages.slice(-3).map((message) => `${message.role}: ${message.content}`).join("\n"));
    }
    context.push(`## Revision Request\n${prompt}`);

    const { object: rawParsed } = await generateObject({
        model,
        schema: RevisionResultSchema,
        system: REVISE_SYSTEM,
        prompt: context.join("\n\n"),
        maxRetries: 2,
    });

    rawParsed.operations = (rawParsed.operations || []).map((operation) => {
        let op = String(operation.op || "").trim().toLowerCase();
        if (["create", "add", "new"].includes(op)) op = "create";
        else if (["update", "edit", "modify", "patch"].includes(op)) op = "update";
        else if (["delete", "remove", "del", "rm"].includes(op)) op = "delete";

        const normalized = { ...operation, op };
        if (normalized.path && !normalized.path.startsWith("/")) normalized.path = `/${normalized.path}`;
        if (normalized.content) normalized.content = normalizeContent(normalized.content);
        if (normalized.search) normalized.search = normalizeContent(normalized.search);
        if (normalized.replace) normalized.replace = normalizeContent(normalized.replace);

        if ((op === "create" || op === "update") && (normalized.content || normalized.replace)) {
            const validation = validateRevisionContent(op === "create" ? normalized.content : normalized.replace, normalized.path);
            if (op === "create") normalized.content = validation.code;
            else normalized.replace = validation.code;
        }
        return normalized;
    });
    return rawParsed;
}
