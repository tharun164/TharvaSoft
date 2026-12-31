import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const storePath = path.join(process.cwd(), "data", "projects.json");

async function readProjects() {
  try {
    return JSON.parse(await fs.readFile(storePath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function writeProjects(projects) {
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(projects, null, 2), "utf8");
}

export const localProjectStore = {
  async create(project) {
    const projects = await readProjects();
    const now = new Date();
    const created = {
      ...project,
      _id: crypto.randomUUID(),
      files: {},
      filesGenerated: [],
      createdAt: now,
      updatedAt: now,
      published: false,
    };
    projects.push(created);
    await writeProjects(projects);
    return created;
  },
  async findById(id) {
    return (await readProjects()).find((project) => project._id === id) || null;
  },
  async findAll() {
    return (await readProjects()).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  },
  async update(id, changes) {
    const projects = await readProjects();
    const index = projects.findIndex((project) => project._id === id);
    if (index === -1) return null;
    projects[index] = { ...projects[index], ...changes, updatedAt: new Date() };
    await writeProjects(projects);
    return projects[index];
  },
  async delete(id) {
    const projects = await readProjects();
    const project = projects.find((item) => item._id === id);
    if (!project) return null;
    await writeProjects(projects.filter((item) => item._id !== id));
    return project;
  },
};
