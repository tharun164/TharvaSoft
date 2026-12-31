
import { Router } from "express";

import {
    createProject,
    getPublicProject,
    deleteProject,
    getProject,
    listProjects,
    publishProject,
    updateProjectFiles
} from "../controllers/projectControllers.js";

import { chat } from "../controllers/chatController.js";

const projectRouter = Router();

// Public Route
projectRouter.get("/public/:id", getPublicProject);

projectRouter.post("/", createProject);
projectRouter.get("/", listProjects);
projectRouter.get("/:id", getProject);
projectRouter.delete("/:id", deleteProject);
projectRouter.put("/:id/files", updateProjectFiles);
projectRouter.post("/:id/publish", publishProject);

//Chat
projectRouter.post("/:id/chat", chat)

export default projectRouter;
