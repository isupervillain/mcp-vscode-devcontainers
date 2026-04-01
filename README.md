# mcp-vscode-devcontainers

MCP server for executing commands in existing VS Code devcontainers.

## Why?

When using VS Code Dev Containers, you often want to run commands inside the container from external tools like OpenCode. This MCP server provides a bridge to execute commands in running VS Code devcontainers without creating new ones.

## Features

- **List running devcontainers** - Find all VS Code devcontainers with their workspace paths
- **Execute commands** - Run commands inside a devcontainer while preserving argv exactly as provided
- **Deterministic resolution** - Uses an explicit `containerId` or a unique workspace path match; does not guess
- **User detection** - Uses an explicit `user` when provided, otherwise prefers `vscode` if present and falls back to the container default
- **Workspace-aware workdir** - Prefers the container's actual mounted workspace destination when available

## Installation

### Published Install

Once published, install it so the `mcp-vscode-devcontainers` CLI is available on your `PATH`:

```bash
npm install -g mcp-vscode-devcontainers
```

### Usage with OpenCode

Preferred config for a published/global install:

```json
{
  "mcp": {
    "vscode-devcontainers": {
      "type": "local",
      "command": ["mcp-vscode-devcontainers"],
      "enabled": true
    }
  }
}
```

### Local Development

```bash
cd /path/to/mcp-vscode-devcontainers
npm install
npm run build
```

For local development without a global install, use the built entrypoint directly:

Add to your `~/.config/opencode/opencode.json`:

```json
{
  "mcp": {
    "vscode-devcontainers": {
        "type": "local",
        "command": [
          "node",
          "/path/to/mcp-vscode-devcontainers/dist/index.js"
        ],
        "enabled": true
      }
  }
}
```

## Tools

### `list_devcontainers`

List all running VS Code devcontainers.

**Input:**

- `rootPath` (optional): Filter containers by workspace path

**Output:**

```
Found 1 devcontainer(s):

Container: my-container (abc123def456)
  Status: running
  Workspace: /home/user/projects/my-project
  Working Directory: /workspaces/my-project
  User: vscode
  Image: vsc-my-project-...
```

### `exec_in_container`

Execute a command inside a running VS Code devcontainer.

**Input:**

- `command` (required): Non-empty command to execute as an array of strings
- `workspacePath` (optional): Workspace path used to resolve a unique container when `containerId` is omitted
- `containerId` (optional): Specific container ID to use, but it must refer to a VS Code devcontainer visible to Docker
- `user` (optional): User to run command as

Resolution order:

1. Use `containerId` when provided
2. Otherwise resolve a unique container from `workspacePath`
3. If omitted, `workspacePath` falls back to the MCP server process current directory
4. If resolution is ambiguous or no unique match exists, the tool returns an error instead of choosing a container automatically

**Example:**

```json
{
  "command": ["make", "lint"]
}
```

If you intentionally want shell behavior, invoke a shell explicitly:

```json
{
  "command": ["sh", "-lc", "make lint && make test"],
  "containerId": "abc123def456"
}
```

Shell operators like `&&`, `|`, `>`, `*`, and `$VAR` are **not** interpreted unless your command explicitly launches a shell.

**Output:**

```
STDOUT:
All checks passed!

Exit code: 0
```

### `get_container_info`

Get detailed information about a devcontainer.

**Input:**

- `containerId` (optional): Container ID or name for a VS Code devcontainer. If omitted, this only succeeds when exactly one devcontainer is running.

**Output:**

```
Container Information:
  ID: abc123def456
  Name: my-container
  Status: running
  Image: vsc-my-project-...
  User: vscode
  Working Directory: /workspaces/my-project
  Workspace Path: /home/user/projects/my-project
  Config Path: /home/user/projects/my-project/.devcontainer/devcontainer.json
```

## How It Works

1. **Container Detection**: Uses Docker labels (`devcontainer.local_folder`) to find VS Code devcontainers
2. **Container Resolution**: Requires an explicit `containerId` or a unique workspace match; ambiguous matches return an error
3. **User Detection**: Uses the requested `user` when provided, otherwise checks for `vscode` and falls back to the container's configured user
4. **Command Execution**: Uses `docker exec` and passes command arguments through exactly as provided
5. **Working Directory Resolution**: Prefers the workspace mount destination from container metadata, then the container working directory, then the configured fallback prefix
6. **Path Conversion**: Normalizes WSL and Windows-style workspace paths when possible

## Configuration

Optional configuration file at `~/.config/mcp-vscode-devcontainers/config.json`:

```json
{
  "defaultUser": "vscode",
  "workingDirPrefix": "/workspaces"
}
```

- `defaultUser`: Fallback user when detection cannot determine a better one
- `workingDirPrefix`: Final fallback prefix used only when the container metadata does not expose a better workspace directory

## Security

- Commands are executed using `execFileSync` and argv arrays are passed through directly to `docker exec`
- This server can execute arbitrary commands inside running containers; only expose it to trusted MCP clients/users
- Container IDs are validated before use and explicit `containerId` values are rejected unless Docker metadata identifies the target as a VS Code devcontainer
- Error messages avoid including full command strings while still returning actionable Docker failures when possible

## Development

```bash
npm run lint
npm run typecheck
npm test
```

## Requirements

- Docker installed and running
- VS Code Dev Containers extension
- Node.js 20+

## License

MIT
