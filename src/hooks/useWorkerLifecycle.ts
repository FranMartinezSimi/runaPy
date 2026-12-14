import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { translate } from "../lib/i18n";
import { loadSettings } from "../lib/settings";
import type {
  EnvPromptState,
  Language,
  PythonVersionOption,
  WorkerStatus,
} from "../types";

interface UseWorkerLifecycleOptions {
  language: Language;
  isRunningAny: boolean;
  workspaceDir: string;
  showToast: (msg: string) => void;
  refreshFiles: () => Promise<void>;
  onResetSessionState: (clearInspectedOverride?: boolean) => void;
  markExecutableCellsStale: () => void;
}

export function useWorkerLifecycle({
  language,
  isRunningAny,
  workspaceDir,
  showToast,
  refreshFiles,
  onResetSessionState,
  markExecutableCellsStale,
}: UseWorkerLifecycleOptions) {
  const [worker, setWorker] = useState<WorkerStatus>({
    running: false,
    pid: null,
    python_version: null,
    rss_mb: 0,
    cpu_pct: 0,
    socket_path: "",
    env_label: "Base",
  });
  const [metricsHistory, setMetricsHistory] = useState<
    { rss: number; cpu: number }[]
  >([]);
  const [peakRssMb, setPeakRssMb] = useState<number>(0);
  const [runElapsedSec, setRunElapsedSec] = useState<number>(0);
  const [switchingPy, setSwitchingPy] = useState<string | null>(null);
  const [envBusy, setEnvBusy] = useState(false);
  const [envPrompt, setEnvPrompt] = useState<EnvPromptState | null>(null);
  const [envPyVersion, setEnvPyVersion] = useState<PythonVersionOption>(
    () => loadSettings().defaultPythonVersion
  );
  const [uvMissing, setUvMissing] = useState(false);
  const [uvInstalling, setUvInstalling] = useState(false);

  useEffect(() => {
    let cancelled = false;
    invoke<{ installed: boolean; version?: string | null }>("check_uv_status")
      .then((info) => {
        if (!cancelled && !info.installed) {
          setUvMissing(true);
        }
      })
      .catch(() => {});

    invoke<WorkerStatus>("start_worker")
      .then((s) => {
        if (!cancelled) {
          setWorker(s);
          setUvMissing(false);
        }
      })
      .catch((err) => console.error("Worker init error:", err));

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const pollMs = isRunningAny ? 1000 : 3500;
    const timer = setInterval(() => {
      invoke<WorkerStatus>("get_worker_status")
        .then((s) => {
          setWorker(s);
          const cpu = s.cpu_pct ?? 0;
          setPeakRssMb((prev) => Math.max(prev, s.rss_mb));
          setMetricsHistory((prev) => [...prev.slice(-39), { rss: s.rss_mb, cpu }]);
        })
        .catch(() => {});
    }, pollMs);
    return () => clearInterval(timer);
  }, [isRunningAny]);

  useEffect(() => {
    if (!isRunningAny) {
      setRunElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const t = setInterval(() => {
      setRunElapsedSec((Date.now() - t0) / 1000);
    }, 200);
    return () => clearInterval(t);
  }, [isRunningAny]);

  const handleInitProjectEnv = async (pyVer?: PythonVersionOption) => {
    if (!workspaceDir) {
      showToast(translate(language, "toast.openFolderFirst"));
      return;
    }
    const chosenVer = pyVer ?? envPyVersion;
    setEnvBusy(true);
    showToast(translate(language, "toast.creatingVenv", { ver: chosenVer }));
    try {
      const st = await invoke<WorkerStatus>("init_project_env", {
        pythonVersion: chosenVer,
      });
      setWorker(st);
      setEnvPrompt(null);
      await refreshFiles();
      showToast(
        translate(language, "toast.venvReady", {
          ver: chosenVer,
          dir: workspaceDir.split("/").pop() ?? workspaceDir,
        })
      );
    } catch (err) {
      showToast(translate(language, "toast.venvError", { err: String(err) }));
    } finally {
      setEnvBusy(false);
    }
  };

  const handleBootstrapExistingVenv = async () => {
    setEnvBusy(true);
    showToast(translate(language, "toast.bootstrappingVenv"));
    try {
      const st = await invoke<WorkerStatus>("bootstrap_existing_venv");
      setWorker(st);
      setEnvPrompt(null);
      showToast(translate(language, "toast.venvBootstrapped"));
    } catch (err) {
      showToast(
        translate(language, "toast.venvBootstrapError", { err: String(err) })
      );
    } finally {
      setEnvBusy(false);
    }
  };

  const handleUseBaseEnv = async () => {
    setEnvBusy(true);
    try {
      const st = await invoke<WorkerStatus>("use_base_env");
      setWorker(st);
      setEnvPrompt(null);
      showToast(translate(language, "toast.usingBase"));
    } catch (err) {
      showToast(translate(language, "toast.baseError", { err: String(err) }));
    } finally {
      setEnvBusy(false);
    }
  };

  const handleSwitchPythonVersion = async (pyVer: PythonVersionOption) => {
    setSwitchingPy(pyVer);
    showToast(translate(language, "toast.switchingPy", { ver: pyVer }));
    try {
      const st = await invoke<WorkerStatus>("switch_python_version", {
        pythonVersion: pyVer,
      });
      setWorker(st);
      onResetSessionState(false);
      setPeakRssMb(0);
      markExecutableCellsStale();
      showToast(
        translate(language, "toast.pyUpdated", {
          ver: st.python_version ?? pyVer,
        })
      );
    } catch (err) {
      showToast(
        translate(language, "toast.pySwitchError", {
          ver: pyVer,
          err: String(err),
        })
      );
    } finally {
      setSwitchingPy(null);
    }
  };

  const handleResetWorkerMemory = async () => {
    await invoke("reset_worker_memory").catch(() => {});
    onResetSessionState(false);
    setPeakRssMb(0);
    markExecutableCellsStale();
    showToast(translate(language, "toast.ramFreed"));
  };

  const handleForceKillWorker = async () => {
    const st = await invoke<WorkerStatus>("force_kill_worker");
    setWorker(st);
    onResetSessionState(false);
    setPeakRssMb(0);
    showToast(translate(language, "toast.workerSigkill"));
  };

  const handleRestartWorker = () => {
    invoke<WorkerStatus>("restart_worker")
      .then((s) => {
        setWorker(s);
        onResetSessionState(true);
        markExecutableCellsStale();
      })
      .catch(() => {});
  };

  const handleInstallUv = async () => {
    setUvInstalling(true);
    showToast(translate(language, "toast.installingUv"));
    try {
      const st = await invoke<WorkerStatus>("install_uv");
      setWorker(st);
      setUvMissing(false);
      showToast(translate(language, "toast.uvInstalled"));
    } catch (err) {
      showToast(
        translate(language, "toast.uvInstallError", { err: String(err) })
      );
    } finally {
      setUvInstalling(false);
    }
  };

  return {
    worker,
    setWorker,
    metricsHistory,
    peakRssMb,
    setPeakRssMb,
    runElapsedSec,
    switchingPy,
    envBusy,
    envPrompt,
    setEnvPrompt,
    envPyVersion,
    setEnvPyVersion,
    uvMissing,
    uvInstalling,
    dismissUvBanner: () => setUvMissing(false),
    handleInstallUv,
    handleInitProjectEnv,
    handleBootstrapExistingVenv,
    handleUseBaseEnv,
    handleSwitchPythonVersion,
    handleResetWorkerMemory,
    handleForceKillWorker,
    handleRestartWorker,
  };
}
