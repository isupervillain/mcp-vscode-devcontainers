import { execFileSync } from "child_process";
import { buildContainerWorkdir, getDefaultUser } from "./detect.js";
import type { ContainerInfo, ContainerInspect, ExecResult } from "./types.js";

export const dockerClient = {
  execFileSync,
};

/**
 * Validate container ID format (alphanumeric with hyphens)
 */
function isValidContainerId(id: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id);
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

function isSameOrNestedPath(pathA: string, pathB: string): boolean {
  const normalizedA = normalizePath(pathA);
  const normalizedB = normalizePath(pathB);

  if (!normalizedA || !normalizedB) {
    return false;
  }

  return (
    normalizedA === normalizedB ||
    normalizedA.startsWith(`${normalizedB}/`) ||
    normalizedB.startsWith(`${normalizedA}/`)
  );
}

function getProcessErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Docker command failed";
  }

  const processError = error as Error & {
    stderr?: string | Buffer;
    stdout?: string | Buffer;
  };

  const stderr = processError.stderr?.toString().trim();
  if (stderr) {
    return stderr;
  }

  const stdout = processError.stdout?.toString().trim();
  if (stdout) {
    return stdout;
  }

  return error.message || "Docker command failed";
}

function resolveWorkspacePath(data: ContainerInspect): string {
  const labels = data.Config?.Labels || {};
  let workspacePath = labels["devcontainer.local_folder"] || "";

  if (workspacePath.startsWith("\\\\")) {
    const match = workspacePath.match(/\\\\wsl(?:\\.localhost|\$)\\[^\\]+(.+)/);
    if (match) {
      workspacePath = match[1].replace(/\\/g, "/");
    }
  } else if (/^[A-Za-z]:\\/.test(workspacePath)) {
    workspacePath = workspacePath.replace(/\\/g, "/");
  }

  return workspacePath;
}

function resolveContainerWorkdir(data: ContainerInspect, workspacePath: string): string {
  const normalizedWorkspacePath = normalizePath(workspacePath);

  if (normalizedWorkspacePath) {
    const workspaceMount = data.Mounts?.find(
      (mount) => normalizePath(mount.Source) === normalizedWorkspacePath
    );

    if (workspaceMount?.Destination) {
      return workspaceMount.Destination;
    }
  }

  if (data.Config?.WorkingDir) {
    return data.Config.WorkingDir;
  }

  if (workspacePath) {
    return buildContainerWorkdir(workspacePath);
  }

  return "";
}

function assertDevContainer(data: ContainerInspect): void {
  const labels = data.Config?.Labels || {};

  if (!labels["devcontainer.local_folder"]) {
    throw new Error("Container is not a VS Code devcontainer");
  }
}

/**
 * Execute a Docker command safely using execFileSync (no shell interpretation)
 */
function dockerExec(args: string[]): string {
  try {
    return dockerClient.execFileSync("docker", args, {
      encoding: "utf-8",
      timeout: 30000,
    }).trim();
  } catch (error) {
    throw new Error(getProcessErrorMessage(error));
  }
}

/**
 * List all running containers with devcontainer labels
 */
export function listDevContainers(rootPath?: string): ContainerInfo[] {
  const filter = "label=devcontainer.local_folder";
  const format = "{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Status}}";

  const output = dockerExec(["ps", "--filter", filter, "--format", format]);
  if (!output) return [];

  const containers: ContainerInfo[] = [];

  for (const line of output.split("\n")) {
    if (!line.trim()) continue;

    const [id] = line.split("\t");
    const info = getContainerInfo(id);

    if (rootPath && !isSameOrNestedPath(info.workspacePath, rootPath)) {
      continue;
    }

    containers.push(info);
  }

  return containers;
}

/**
 * Get detailed information about a container
 */
export function getContainerInfo(containerId: string): ContainerInfo {
  if (!isValidContainerId(containerId)) {
    throw new Error("Invalid container ID format");
  }

  const raw = dockerExec(["inspect", "--format", "{{json .}}", containerId]);

  let data: ContainerInspect;
  try {
    data = JSON.parse(raw) as ContainerInspect;
  } catch {
    throw new Error("Failed to parse container info");
  }

  assertDevContainer(data);

  const labels = data.Config?.Labels || {};
  const workspacePath = resolveWorkspacePath(data);
  const workdir = resolveContainerWorkdir(data, workspacePath);
  const user = data.Config?.User || getDefaultUser();
  const configPath = labels["devcontainer.config_file"] || "";

  return {
    id: data.Id?.substring(0, 12) || containerId,
    name: data.Name?.replace(/^\//, "") || "",
    workspacePath,
    workdir,
    user,
    status: data.State?.Status || "unknown",
    configPath,
    image: data.Config?.Image || "",
  };
}

export function findContainersByPath(path: string): ContainerInfo[] {
  const containers = listDevContainers();
  const normalizedPath = normalizePath(path);

  if (!normalizedPath) {
    return [];
  }

  const exactMatches = containers.filter(
    (container) => normalizePath(container.workspacePath) === normalizedPath
  );
  if (exactMatches.length > 0) {
    return exactMatches;
  }

  return containers.filter((container) =>
    isSameOrNestedPath(container.workspacePath, path)
  );
}

/**
 * Find a container by workspace path
 */
export function findContainerByPath(path: string): ContainerInfo | null {
  const matches = findContainersByPath(path);
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Execute a command inside a container safely
 */
export function execInContainer(
  containerId: string,
  command: string[],
  user?: string,
  workdir?: string
): ExecResult {
  if (!isValidContainerId(containerId)) {
    return {
      stdout: "",
      stderr: "Invalid container ID format",
      exitCode: 1,
    };
  }

  if (command.length === 0) {
    return {
      stdout: "",
      stderr: "Command must contain at least one argument",
      exitCode: 1,
    };
  }

  try {
    const container = getContainerInfo(containerId);
    const execUser = user || detectContainerUser(containerId);
    const execWorkdir = workdir || container.workdir;
    const dockerArgs = ["exec"];

    if (execUser) {
      dockerArgs.push("-u", execUser);
    }

    if (execWorkdir) {
      dockerArgs.push("-w", execWorkdir);
    }

    dockerArgs.push(containerId, ...command);

    const output = dockerClient.execFileSync("docker", dockerArgs, {
      encoding: "utf-8",
      timeout: 60000,
    });

    return {
      stdout: output,
      stderr: "",
      exitCode: 0,
    };
  } catch (error) {
    const processError = error as Error & {
      stdout?: string | Buffer;
      status?: number;
    };

    return {
      stdout: processError.stdout?.toString() || "",
      stderr: getProcessErrorMessage(error),
      exitCode: processError.status || 1,
    };
  }
}

/**
 * Detect the best user to use for a container
 * If container user is root but vscode user exists, use vscode
 */
export function detectContainerUser(containerId: string): string {
  if (!isValidContainerId(containerId)) {
    return getDefaultUser();
  }

  try {
    const output = dockerExec(["exec", containerId, "cat", "/etc/passwd"]);
    if (output.includes("vscode:")) {
      return "vscode";
    }
  } catch {
    // Ignore errors, fall back to default
  }

  try {
    const info = getContainerInfo(containerId);
    return info.user || getDefaultUser();
  } catch {
    return getDefaultUser();
  }
}

/**
 * Check if Docker is available
 */
export function isDockerAvailable(): boolean {
  try {
    dockerClient.execFileSync("docker", ["info"], {
      encoding: "utf-8",
      timeout: 5000,
    });
    return true;
  } catch {
    return false;
  }
}
