
import express from "express";
import "dotenv/config";
import cors from "cors";
import { connectToDatabase } from "./config/db.js";
import projectRouter from "./routes/projectRoutes.js";
//6:00:00
const app = express();

await connectToDatabase();

const origins = (process.env.ORIGINS || "http://localhost:5173").split(",").map((origin)=>origin.trim()).filter(Boolean);
app.use(cors({
    origin: origins,
    credentials: true
}));

app.use(express.json());

app.get("/", (req, res) => res.send("Server is Live!"));
app.use("/api/projects",projectRouter)

// Centralized error handler
app.use((err, _req, res, _next) => {
    console.error(`[Error] ${err.message}`);
    const status = err.status || err.statusCode || 500;
    res.status(status).json({ error: err.message });
});

const port = process.env.PORT || 3000;

app.listen(port, () => {
    console.log(`Server is running at http://localhost:${port}`);
});
