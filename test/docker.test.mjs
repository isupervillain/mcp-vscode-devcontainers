import assert from "node:assert/strict";
import test from "node:test";

import {
  dockerClient,
  execInContainer,
  findContainersByPath,
  getContainerInfo,
} from "../dist/docker.js";

const serial = { concurrency: false };

function createInspect({
  id,
  name,
  workspacePath,
  destination = "/workspace",
  user = "node",
  workingDir = "/tmp",
  isDevcontainer = true,
}) {
  return JSON.stringify({
    Id: `${id}0000000000000000`,
    Name: `/${name}`,
    Config: {
      User: user,
      WorkingDir: workingDir,
      Labels: isDevcontainer
        ? {
            "devcontainer.local_folder": workspacePath,
            "devcontainer.config_file": `${workspacePath}/.devcontainer/devcontainer.json`,
          }
        : {},
      Image: "example/image:latest",
    },
    State: {
      Status: "running",
      Running: true,
    },
    Mounts: [
      {
        Source: workspacePath,
        Destination: destination,
        Type: "bind",
      },
    ],
  });
}

test("execInContainer preserves argv and uses detected user/workdir", serial, (t) => {
  const originalExec = dockerClient.execFileSync;
  let execArgs;

  dockerClient.execFileSync = (_command, args) => {
    if (args[0] === "inspect") {
      return createInspect({
        id: "abc123def456",
        name: "project-a",
        workspacePath: "/home/user/project-a",
      });
    }

    if (
      args[0] === "exec" &&
      args[1] === "abc123def456" &&
      args[2] === "cat" &&
      args[3] === "/etc/passwd"
    ) {
      return "root:x:0:0:root:/root:/bin/sh\nvscode:x:1000:1000::/home/vscode:/bin/bash\n";
    }

    execArgs = args;
    return "ok";
  };

  t.after(() => {
    dockerClient.execFileSync = originalExec;
  });

  const result = execInContainer("abc123def456", [
    "python",
    "-c",
    "print('a b'); echo $HOME && ls *.ts",
  ]);

  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout, "ok");
  assert.deepEqual(execArgs, [
    "exec",
    "-u",
    "vscode",
    "-w",
    "/workspace",
    "abc123def456",
    "python",
    "-c",
    "print('a b'); echo $HOME && ls *.ts",
  ]);
});

test("getContainerInfo prefers workspace mount destination as workdir", serial, (t) => {
  const originalExec = dockerClient.execFileSync;

  dockerClient.execFileSync = (_command, args) => {
    if (args[0] === "inspect") {
      return createInspect({
        id: "abc123def456",
        name: "project-a",
        workspacePath: "/home/user/project-a",
        destination: "/custom/workspace",
        workingDir: "/fallback",
      });
    }

    throw new Error(`Unexpected docker args: ${args.join(" ")}`);
  };

  t.after(() => {
    dockerClient.execFileSync = originalExec;
  });

  const info = getContainerInfo("abc123def456");

  assert.equal(info.workspacePath, "/home/user/project-a");
  assert.equal(info.workdir, "/custom/workspace");
});

test("getContainerInfo rejects explicit containerId for non-devcontainers", serial, (t) => {
  const originalExec = dockerClient.execFileSync;

  dockerClient.execFileSync = (_command, args) => {
    if (args[0] === "inspect") {
      return createInspect({
        id: "abc123def456",
        name: "plain-container",
        workspacePath: "/home/user/project-a",
        isDevcontainer: false,
      });
    }

    throw new Error(`Unexpected docker args: ${args.join(" ")}`);
  };

  t.after(() => {
    dockerClient.execFileSync = originalExec;
  });

  assert.throws(() => getContainerInfo("abc123def456"), /not a VS Code devcontainer/);
});

test("execInContainer rejects explicit containerId for non-devcontainers", serial, (t) => {
  const originalExec = dockerClient.execFileSync;

  dockerClient.execFileSync = (_command, args) => {
    if (args[0] === "inspect") {
      return createInspect({
        id: "abc123def456",
        name: "plain-container",
        workspacePath: "/home/user/project-a",
        isDevcontainer: false,
      });
    }

    throw new Error(`Unexpected docker args: ${args.join(" ")}`);
  };

  t.after(() => {
    dockerClient.execFileSync = originalExec;
  });

  const result = execInContainer("abc123def456", ["pwd"]);

  assert.equal(result.exitCode, 1);
  assert.match(result.stderr, /not a VS Code devcontainer/);
});

test("findContainersByPath returns exact matches or all nested matches", serial, (t) => {
  const originalExec = dockerClient.execFileSync;

  dockerClient.execFileSync = (_command, args) => {
    if (args[0] === "ps") {
      return [
        "abc123def456\tproject-a\timage\trunning\tUp 1 minute",
        "def456abc123\tproject-b\timage\trunning\tUp 1 minute",
      ].join("\n");
    }

    if (args[0] === "inspect" && args[3] === "abc123def456") {
      return createInspect({
        id: "abc123def456",
        name: "project-a",
        workspacePath: "/repo/a",
      });
    }

    if (args[0] === "inspect" && args[3] === "def456abc123") {
      return createInspect({
        id: "def456abc123",
        name: "project-b",
        workspacePath: "/repo/b",
      });
    }

    throw new Error(`Unexpected docker args: ${args.join(" ")}`);
  };

  t.after(() => {
    dockerClient.execFileSync = originalExec;
  });

  const exact = findContainersByPath("/repo/a");
  const nested = findContainersByPath("/repo");

  assert.equal(exact.length, 1);
  assert.equal(exact[0].id, "abc123def456");
  assert.equal(nested.length, 2);
});

test("findContainersByPath returns no matches for an empty search path", serial, (t) => {
  const originalExec = dockerClient.execFileSync;

  dockerClient.execFileSync = (_command, args) => {
    if (args[0] === "ps") {
      return "abc123def456\tproject-a\timage\trunning\tUp 1 minute";
    }

    if (args[0] === "inspect") {
      return createInspect({
        id: "abc123def456",
        name: "project-a",
        workspacePath: "/repo/a",
      });
    }

    throw new Error(`Unexpected docker args: ${args.join(" ")}`);
  };

  t.after(() => {
    dockerClient.execFileSync = originalExec;
  });

  assert.deepEqual(findContainersByPath(""), []);
});
