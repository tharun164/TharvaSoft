import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import debounce from "lodash.debounce";
import toast from "react-hot-toast";
import api from "../api/api";

const AppContext = createContext(undefined);

export function AppContextProvider({ children }) {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [activeProject, setActiveProject] = useState(null);
  const [loadingActiveProject, setLoadingActiveProject] = useState(true);
  const [chatLoading, setChatLoading] = useState(false);
  const [generatingProject, setGeneratingProject] = useState(false);
  const [activeFile, setActiveFile] = useState("/App.js");
  const [showCode, setShowCode] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      setLoadingProjects(true);
      const { data } = await api.get("/api/projects");
      setProjects(data);
    } catch (err) {
      console.error("Failed to list projects:", err);
      toast.error(err?.response?.data?.error || "Failed to load projects");
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  const loadProject = useCallback(async (id, silent = false) => {
    if (!silent) setLoadingActiveProject(true);
    try {
      const { data } = await api.get(`/api/projects/${id}`);
      setActiveProject(data);
      const files = Object.keys(data.files || {});
      if (files.length) {
        setActiveFile((previous) =>
          files.includes(previous) ? previous : files.includes("/App.js") ? "/App.js" : files[0]
        );
      }
    } catch (err) {
      console.error("Failed to load project:", err);
      if (!silent) {
        toast.error(err?.response?.data?.error || "Failed to load project");
        navigate("/");
      }
    } finally {
      if (!silent) setLoadingActiveProject(false);
    }
  }, [navigate]);

  useEffect(() => {
    if (!activeProject?._id) return;
    const ongoing = ["generating", "pending", "revising"].includes(activeProject.status);
    if (!ongoing) {
      setChatLoading(false);
      return;
    }
    setChatLoading(true);
    const interval = setInterval(() => loadProject(activeProject._id, true), 2000);
    return () => clearInterval(interval);
  }, [activeProject?._id, activeProject?.status, loadProject]);

  const handleGenerate = useCallback(async (prompt) => {
    setGeneratingProject(true);
    try {
      const { data } = await api.post("/api/projects", { prompt });
      toast.success("AI Agent is planning structure...");
      navigate(`/builder/${data._id}`);
    } catch (err) {
      console.error("Failed to generate project:", err);
      toast.error(err?.response?.data?.error || "Failed to generate project");
    } finally {
      setGeneratingProject(false);
    }
  }, [navigate]);

  const handleDelete = useCallback(async (id) => {
    try {
      await api.delete(`/api/projects/${id}`);
      setProjects((previous) => previous.filter((project) => project._id !== id));
      toast.success("Project deleted successfully");
    } catch (err) {
      console.error("Failed to delete project:", err);
      toast.error(err?.response?.data?.error || "Failed to delete project");
    }
  }, []);

  const handleChat = useCallback(async (prompt) => {
    if (!activeProject) return;
    setChatLoading(true);
    try {
      const { data } = await api.post(`/api/projects/${activeProject._id}/chat`, { prompt });
      setActiveProject(data);
      if (data.errors?.length) toast.error(`${data.errors.length} revision patch(es) failed`);
      else toast.success(`Updated to version ${data.version}`);
    } catch (err) {
      console.error("Revision request failed:", err);
      toast.error(err?.response?.data?.error || "Revision request failed");
    } finally {
      setChatLoading(false);
    }
  }, [activeProject]);

  const debouncedSave = useMemo(
    () => debounce(async (files, id) => {
      try {
        await api.put(`/api/projects/${id}/files`, { files });
      } catch (err) {
        console.error("Failed to auto-save files:", err);
        toast.error(err?.response?.data?.error || "Failed to save code modifications");
      }
    }, 1000),
    []
  );

  useEffect(() => () => debouncedSave.flush(), [debouncedSave]);

  const updateProjectFiles = useCallback((files) => {
    if (!activeProject) return;
    debouncedSave(files, activeProject._id);
  }, [activeProject, debouncedSave]);

  return (
    <AppContext.Provider value={{
      projects,
      loadingProjects,
      activeProject,
      loadingActiveProject,
      chatLoading,
      generatingProject,
      activeFile,
      showCode,
      setActiveFile,
      setShowCode,
      loadProjects,
      loadProject,
      handleGenerate,
      handleDelete,
      updateProjectFiles,
      handleChat,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error("useAppContext must be used within an AppContextProvider");
  }
  return context;
}
