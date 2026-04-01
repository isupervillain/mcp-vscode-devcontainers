import { z } from "zod";
import { getContainerInfo, listDevContainers } from "../docker.js";

export const getContainerInfoSchema = z.object({
  containerId: z
    .string()
    .optional()
    .describe("Optional: container ID or name. If omitted, this only works when exactly one devcontainer is running."),
});

export const infoToolDeps = {
  getContainerInfo,
  listDevContainers,
};

export function handleGetContainerInfo(input: z.infer<typeof getContainerInfoSchema>) {
  try {
    let containerId = input.containerId;

    if (!containerId) {
      const containers = infoToolDeps.listDevContainers();
      if (containers.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No running devcontainers found.",
            },
          ],
          isError: true,
        };
      }

      if (containers.length > 1) {
        const options = containers
          .map((container) => `${container.name} (${container.id}) - ${container.workspacePath}`)
          .join("\n");

        return {
          content: [
            {
              type: "text" as const,
              text:
                "Multiple running devcontainers found. Provide containerId explicitly.\n\n" +
                `Matches:\n${options}`,
            },
          ],
          isError: true,
        };
      }

      containerId = containers[0].id;
    }

    const info = infoToolDeps.getContainerInfo(containerId);

    const text =
      `Container Information:\n` +
      `  ID: ${info.id}\n` +
      `  Name: ${info.name}\n` +
      `  Status: ${info.status}\n` +
      `  Image: ${info.image}\n` +
      `  User: ${info.user}\n` +
      `  Working Directory: ${info.workdir}\n` +
      `  Workspace Path: ${info.workspacePath}\n` +
      `  Config Path: ${info.configPath}`;

    return {
      content: [
        {
          type: "text" as const,
          text,
        },
      ],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";

    return {
      content: [
        {
          type: "text" as const,
          text: `Error getting container info: ${message}`,
        },
      ],
      isError: true,
    };
  }
}
