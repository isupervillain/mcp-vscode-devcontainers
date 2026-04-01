import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import { z } from "zod";
import type { MCPConfig } from "./types.js";

const CONFIG_PATH = join(homedir(), ".config", "mcp-vscode-devcontainers", "config.json");
const configSchema = z.object({
  defaultUser: z.string().min(1).optional(),
  workingDirPrefix: z.string().min(1).optional(),
});

// Cache config to avoid repeated file reads
let cachedConfig: MCPConfig | null = null;

/**
 * Load configuration from file (cached)
 */
export function loadConfig(): MCPConfig {
  if (cachedConfig) return cachedConfig;

  if (existsSync(CONFIG_PATH)) {
    try {
      const content = readFileSync(CONFIG_PATH, "utf-8");
      const parsed = configSchema.safeParse(JSON.parse(content));
      if (parsed.success) {
        cachedConfig = parsed.data;
        return cachedConfig;
      }
    } catch {
      // Return default config if file is invalid
    }
  }

  cachedConfig = {
    defaultUser: "vscode",
    workingDirPrefix: "/workspaces",
  };
  return cachedConfig;
}

/**
 * Get the default user for container execution
 * Priority: config file > "vscode" default
 */
export function getDefaultUser(): string {
  const config = loadConfig();
  return config.defaultUser || "vscode";
}

/**
 * Detect the current working directory from environment
 */
export function getCurrentDirectory(): string {
  return process.cwd();
}

/**
 * Build the container working directory path
 */
export function buildContainerWorkdir(workspacePath: string): string {
  const projectName = workspacePath.split("/").filter(Boolean).pop() || "";
  const config = loadConfig();
  const prefix = config.workingDirPrefix || "/workspaces";
  return `${prefix}/${projectName}`;
}
