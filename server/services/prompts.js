export const FILE_PLAN_SYSTEM = `You are a senior React and UI/UX engineer.
Plan a complete React website using concise file paths beginning with /.
Include /App.js, /styles.css, and only supporting components that are necessary.
Return a projectName and projectDescription with a practical file list.
Do not include markdown or prose.`;

export const REVISE_SYSTEM = `You revise an existing React website.
Return operations only as create, update, or delete actions.
For updates, provide exact search and replace text.
Keep existing paths and exports compatible with /App.js.
Do not remove working features unless requested.`;

export function buildFileCodeSystem(allFiles, alreadyGeneratedFiles) {
    const planned = allFiles.map((file) => `${file.path}: ${file.description}`).join("\n");
    const generated = Object.keys(alreadyGeneratedFiles || {}).join(", ") || "none";
    return `You are a senior React developer. Generate only the requested file content with no markdown fences.
Use React 19-compatible syntax and Tailwind utility classes when useful.
The planned files are:
${planned}

Already generated: ${generated}
Keep imports valid, use self-closing JSX void elements, and export the component expected by /App.js.
`;
}