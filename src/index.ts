#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { isDockerAvailable } from "./docker.js";
import {
  listDevContainersSchema,
  handleListDevContainers,
} from "./tools/list.js";
import {
  execInContainerSchema,
  handleExecInContainer,
} from "./tools/exec.js";
import {
  getContainerInfoSchema,
  handleGetContainerInfo,
} from "./tools/info.js";

// Create the MCP server
const server = new McpServer({
  name: "vscode-devcontainers",
  version: "0.1.0",
});

// Register list_devcontainers tool
server.tool(
  "list_devcontainers",
  "List all running VS Code devcontainers. Shows container ID, name, workspace path, user, and status.",
  listDevContainersSchema.shape,
  handleListDevContainers
);

// Register exec_in_container tool
server.tool(
  "exec_in_container",
  "Execute a command inside a running VS Code devcontainer. Uses containerId directly or requires a unique workspace path match; command arguments are passed through exactly as provided.",
  execInContainerSchema.shape,
  handleExecInContainer
);

// Register get_container_info tool
server.tool(
  "get_container_info",
  "Get detailed information about a VS Code devcontainer including ID, name, status, user, working directory, workspace path, and config path.",
  getContainerInfoSchema.shape,
  handleGetContainerInfo
);

// Main function
async function main() {
  // Check if Docker is available
  if (!isDockerAvailable()) {
    console.error("Error: Docker is not available. Make sure Docker is installed and running.");
    process.exit(1);
  }

  // Start the server with stdio transport
  const transport = new StdioServerTransport();
  
  // Handle transport errors
  transport.onclose = () => {
    console.error("Transport closed");
    process.exit(0);
  };
  
  transport.onerror = (error) => {
    console.error("Transport error:", error);
    process.exit(1);
  };

  await server.connect(transport);
  console.error("MCP VS Code Devcontainers server started");
}

// Handle process signals
process.on("SIGINT", () => {
  console.error("Received SIGINT, shutting down...");
  process.exit(0);
});

process.on("SIGTERM", () => {
  console.error("Received SIGTERM, shutting down...");
  process.exit(0);
});

// Run the server
main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
