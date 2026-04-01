import { z } from "zod";
import { execInContainer, findContainersByPath, listDevContainers } from "../docker.js";
import { getCurrentDirectory } from "../detect.js";

export const execInContainerSchema = z.object({
  command: z
    .array(z.string())
    .min(1)
    .describe("Command to execute as array of strings (e.g., ['make', 'lint'])"),
  workspacePath: z
    .string()
    .optional()
    .describe("Optional: workspace path to find container. Uses current directory if not specified."),
  containerId: z
    .string()
    .optional()
    .describe("Optional: specific container ID to use. Requires no workspace resolution when provided."),
  user: z
    .string()
    .optional()
    .describe("Optional: user to run command as. Auto-detects from container if not specified."),
});

export const execToolDeps = {
  execInContainer,
  findContainersByPath,
  listDevContainers,
  getCurrentDirectory,
};

export function handleExecInContainer(input: z.infer<typeof execInContainerSchema>) {
  try {
    let containerId = input.containerId;
    let workdir: string | undefined;

    if (!containerId) {
      const searchPath = input.workspacePath || execToolDeps.getCurrentDirectory();
      const matches = execToolDeps.findContainersByPath(searchPath);

      if (matches.length === 0) {
        const containers = execToolDeps.listDevContainers();
        if (containers.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: "No running devcontainers found. Make sure a VS Code devcontainer is running.",
              },
            ],
            isError: true,
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text:
                `Unable to resolve a devcontainer for workspace path: ${searchPath}\n` +
                "Provide an explicit workspacePath or containerId.",
            },
          ],
          isError: true,
        };
      }

      if (matches.length > 1) {
        const options = matches
          .map((container) => `${container.name} (${container.id}) - ${container.workspacePath}`)
          .join("\n");

        return {
          content: [
            {
              type: "text" as const,
              text:
                `Multiple devcontainers match workspace path: ${searchPath}\n` +
                `Provide containerId explicitly.\n\nMatches:\n${options}`,
            },
          ],
          isError: true,
        };
      }

      containerId = matches[0].id;
      workdir = matches[0].workdir || undefined;
    }

    const result = execToolDeps.execInContainer(
      containerId,
      input.command,
      input.user,
      workdir
    );

    const output: string[] = [];
    if (result.stdout) {
      output.push(`STDOUT:\n${result.stdout}`);
    }
    if (result.stderr) {
      output.push(`STDERR:\n${result.stderr}`);
    }
    output.push(`Exit code: ${result.exitCode}`);

    return {
      content: [
        {
          type: "text" as const,
          text: output.join("\n\n"),
        },
      ],
      isError: result.exitCode !== 0,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";

    return {
      content: [
        {
          type: "text" as const,
          text: `Error executing command: ${message}`,
        },
      ],
      isError: true,
    };
  }
}
