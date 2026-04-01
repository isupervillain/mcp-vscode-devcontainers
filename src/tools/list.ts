import { z } from "zod";
import { listDevContainers } from "../docker.js";

export const listDevContainersSchema = z.object({
  rootPath: z
    .string()
    .optional()
    .describe("Optional: filter containers by workspace path"),
});

export function handleListDevContainers(input: z.infer<typeof listDevContainersSchema>) {
  try {
    const containers = listDevContainers(input.rootPath);

    if (containers.length === 0) {
      return {
        content: [
          {
            type: "text" as const,
            text: "No running devcontainers found.",
          },
        ],
      };
    }

    const text = containers
      .map(
        (c) =>
          `Container: ${c.name} (${c.id})\n` +
          `  Status: ${c.status}\n` +
          `  Workspace: ${c.workspacePath}\n` +
          `  Working Directory: ${c.workdir}\n` +
          `  User: ${c.user}\n` +
          `  Image: ${c.image}`
      )
      .join("\n\n");

    return {
      content: [
        {
          type: "text" as const,
          text: `Found ${containers.length} devcontainer(s):\n\n${text}`,
        },
      ],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";

    return {
      content: [
        {
          type: "text" as const,
          text: `Error listing containers: ${message}`,
        },
      ],
      isError: true,
    };
  }
}
