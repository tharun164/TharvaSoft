import { Project } from "../models/Project.js";
import crypto from "crypto";
import mongoose from "mongoose";
import { generateProject } from "../services/ai.js";
import { localProjectStore } from "../services/localProjectStore.js";

const useLocalStore = () => mongoose.connection.readyState !== 1;

function hashContent(content){
    return crypto.createHash("md5").update(content).digest("hex").slice(0,12)
}

//Post /api/projects
//Create a new project from an AI prompt.
export async function createProject(req,res){
    const{prompt} = req.body;
    if(!prompt || typeof prompt !== 'string'){
        res.status(400).json({error: "prompt is required"});
        return;
    }

    //CREATE project in DB immediately with "pending" status
    const projectData = {
        name:"Planning project....",
        description:prompt,
        files:{},
        messages:[
            {role:"user",content:prompt},
            {role:"assistant",content:"Planning project structure..."},
        ],
        version:0,
        status:"pending",
        filesPlanned:[],
        currentFile:null,
        error:null,
    };
    const project = useLocalStore() ? await localProjectStore.create(projectData) : await Project.create(projectData);

    //Start background generation
   runBackgroundGeneration(project._id.toString(), prompt).catch((err) => {
    console.error(`[Background AI] Fatal generation error for project ${project._id}:`, err);
});
    res.status(201).json({
    _id: project._id,
    name: project.name,
    description: project.description,
    files: {},
    messages: project.messages,
    version: project.version,
    status: project.status,
    filesPlanned: project.filesPlanned,
    filesGenerated: project.filesGenerated,
    currentFile: project.currentFile,
    error: project.error,
   createdAt: project.createdAt,
});
}
//Background worker to progressive generate files and updates database in real-time.
async function runBackgroundGeneration(projectId,prompt){
    try {
        console.log(`[Background AI] Starting genration for project ${projectId}`);
        const result = await generateProject(prompt, {
            onPlan: async (plan) =>{
                console.log(`[Background AI] Plan created for project ${projectId}. Planned ${plan.files.length} files.`);
                const fileList = plan.files.map((f)=> `-\`${f.path}\`:${f.description}`).join("\n");
                const changes = {
                    name: plan.projectName || "Generated Project",
                    status: "generating",
                    filesPlanned: plan.files,
                    $push: {
                        messages: {
                            role: "assistant",
                            content: `Planned website structure:\n${fileList}`,
                            timestamp: new Date(),
                        }
                    }
                };
                if (useLocalStore()) {
                    const project = await localProjectStore.findById(projectId);
                    if (project) {
                        project.name = changes.name;
                        project.status = changes.status;
                        project.filesPlanned = changes.filesPlanned;
                        project.messages.push(changes.$push.messages);
                        await localProjectStore.update(projectId, project);
                    }
                } else {
                    await Project.findByIdAndUpdate(projectId, changes);
                }
            },
            onFileStart: async (path)=>{
                console.log(`[Background AI] Starting file ${path} for project ${projectId}`);
                if (useLocalStore()) {
                    await localProjectStore.update(projectId, { currentFile: path });
                } else {
                    await Project.findByIdAndUpdate(projectId, { currentFile:path });
                }
            },
            onFileComplete: async(path, code)=>{
                console.log(`[Background AI] Finished file ${path} for project ${projectId}`);

                const project = useLocalStore()
                    ? await localProjectStore.findById(projectId)
                    : await Project.findById(projectId);

                if(project){
                    project.files = project.files || {};
                    project.files[path] = {content: code, hash: hashContent(code)};
                    project.filesGenerated = [...(project.filesGenerated || []), path];
                    project.messages.push({
                        role:"assistant",
                        content:`Created file "${path}"`,
                        timestamp: new Date(),
                    });
                    project.currentFile = null;
                    project.markModified("files");
                    if (useLocalStore()) {
                        await localProjectStore.update(projectId, project);
                    } else {
                        await project.save();
                    }
                }
            }
        })

        console.log(`[Background AI] Successfully generated project ${projectId}`);

        const project = useLocalStore()
            ? await localProjectStore.findById(projectId)
            : await Project.findById(projectId);
        if(project){
            project.status = "completed";
            project.version = 1;
            if(result.name){
                project.name = result.name;
            }
            project.messages.push({
                role: "assistant",
                content: `Website generation complete ! You can view and edit the files`,
                timestamp: new Date(),
            })
            if (useLocalStore()) {
                await localProjectStore.update(projectId, project);
            } else {
                await project.save();
            }
        }
    } catch (err) {
        console.error(`[background AI] Fatal generation error for project ${projectId}:`,err);
        const failedChanges = {
            status:"failed",
            error:err.message,
            $push:{
                messages:{
                    role:"assistant",
                    content:`Generation failed: ${err.message}`,
                    timestamp:new Date()
                }
            }
        };
        if (useLocalStore()) {
            const project = await localProjectStore.findById(projectId);
            if (project) {
                project.status = "failed";
                project.error = err.message;
                project.messages.push(failedChanges.$push.messages);
                await localProjectStore.update(projectId, project);
            }
        } else {
            await Project.findByIdAndUpdate(projectId, failedChanges);
        }
    }
}
//GET /api/projects
//List all projects owned by the user (summary only, no file contents).
export async function listProjects(req, res){
    const projects = useLocalStore() ? await localProjectStore.findAll() : await Project.find(
        {},
        {name:1,description:1,version:1,createdAt:1,updatedAt:1}
    ).sort({updatedAt: -1});

    res.json(projects)
}
//GET /api/projects/:id
//Get full project details.
export async function getProject(req, res){
    const project = useLocalStore()
        ? await localProjectStore.findById(req.params.id)
        : await Project.findById(req.params.id)

    if(!project){
        res.status(404).json({error:"Project not found"});
        return;
    }
    const filesObj = {};
    for(const [path, entry] of  Object.entries(project.files)){
        filesObj[path] = entry.content;
    }

    res.json({
        _id: project._id,
    name: project.name,
    description: project.description,
    files: filesObj,
    messages: project.messages,
    version: project.version,
    status: project.status,
    filesPlanned: project.filesPlanned,
    filesGenerated: project.filesGenerated,
    currentFile: project.currentFile,
    error: project.error,
   createdAt: project.createdAt,
   updatedAt: project.updatedAt,
    })
}
//DELETE /api/projects/:id
//DELETE a project.
export async function deleteProject(req, res){
    const result = useLocalStore()
        ? await localProjectStore.delete(req.params.id)
        : await Project.findByIdAndDelete(req.params.id)
    if(!result){
        res.status(404).json({error:"Project not found"});
        return;;
    }
    res.json({success:true})
}
//PUT /api/projects/:id/files
//Update project files (manual edits).
export async function updateProjectFiles(req, res){
    const {files} = req.body;
    if(!files || typeof files !== 'object'){
        res.status(400).json({error:"files object is required"});
        return
    }
    const project = useLocalStore()
        ? await localProjectStore.findById(req.params.id)
        : await Project.findById(req.params.id)
    
    if(!project){
        res.status(404).json({error:"Project not found"});
        return;
    }

    //Rebuild project files map with content & hashes
    const newFiles = {};
    for (const [path, content] of Object.entries(files)){
        if(typeof content === "string"){
            newFiles[path] = {content, hash: hashContent(content)}
        }
    }

    if (useLocalStore()) {
        await localProjectStore.update(req.params.id, { files: newFiles });
        project.files = newFiles;
    } else {
        project.files = newFiles;
        await project.save();
    }

    const filesObj = {};
for (const [path, entry] of Object.entries(project.files)) {
    filesObj[path] = entry.content;
}

    res.json({
        _id: project._id,
    name: project.name,
    description: project.description,
    files: filesObj,
    messages: project.messages,
    version: project.version,
   createdAt: project.createdAt,
   updatedAt: project.updatedAt,
    })
}

//POST /api/projects/:id/Publish
//Mark a project as publicly published.
export async function publishProject(req, res){
    const project = useLocalStore()
        ? await localProjectStore.update(req.params.id, { published: true })
        : await Project.findByIdAndUpdate(req.params.id, { published:true }, { returnDocument:"after" });

    if(!project){
        res.status(404).json({error:"Project not found"});
    return;
    }

    res.json({success:true, published:project.published});
}


//GET /api/projects/Publish/:id
//Get a publicly project deatils(without auth).
export async function getPublicProject(req, res){
    const project = useLocalStore()
        ? await localProjectStore.findById(req.params.id)
        : await Project.findById(req.params.id);
    if(!project){
        res.status(404).json({error:"Project not found"});
        return;
    }
    if(!project.published){
        res.status(403).json({error:"Project is not published yet"});
        return;
    }

    const filesObj = {};
     for (const [path, entry] of Object.entries(project.files)){
            filesObj[path] = entry.content;  
    }
    res.json({
        _id: project._id,
    name: project.name,
    description: project.description,
    files: filesObj,
    version: project.version,
    })
}