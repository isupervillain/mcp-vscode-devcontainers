import assert from "node:assert/strict";
import test from "node:test";

import { execToolDeps, handleExecInContainer } from "../dist/tools/exec.js";

const serial = { concurrency: false };

const container = {
  id: "abc123def456",
  name: "project-a",
  workspacePath: "/repo/a",
  workdir: "/workspace/a",
  user: "node",
  status: "running",
  configPath: "/repo/a/.devcontainer/devcontainer.json",
  image: "image",
};

function restoreDeps(t, overrides) {
  const originals = Object.fromEntries(
    Object.entries(overrides).map(([key]) => [key, execToolDeps[key]])
  );

  Object.assign(execToolDeps, overrides);
  t.after(() => {
    Object.assign(execToolDeps, originals);
  });
}

test("handleExecInContainer uses a unique resolved container and preserves undefined user", serial, (t) => {
  let receivedArgs;

  restoreDeps(t, {
    getCurrentDirectory: () => "/repo/a",
    findContainersByPath: () => [container],
    listDevContainers: () => [container],
    execInContainer: (...args) => {
      receivedArgs = args;
      return { stdout: "ok", stderr: "", exitCode: 0 };
    },
  });

  const result = handleExecInContainer({ command: ["pwd"] });

  assert.equal(result.isError, false);
  assert.match(result.content[0].text, /STDOUT:\nok/);
  assert.deepEqual(receivedArgs, ["abc123def456", ["pwd"], undefined, "/workspace/a"]);
});

test("handleExecInContainer returns an ambiguity error instead of using the first container", serial, (t) => {
  restoreDeps(t, {
    getCurrentDirectory: () => "/repo",
    findContainersByPath: () => [container, { ...container, id: "def456abc123", name: "project-b" }],
    listDevContainers: () => [container],
    execInContainer: () => {
      throw new Error("should not execute");
    },
  });

  const result = handleExecInContainer({ command: ["pwd"] });

  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /Multiple devcontainers match workspace path/);
});

test("handleExecInContainer reports no running containers cleanly", serial, (t) => {
  restoreDeps(t, {
    getCurrentDirectory: () => "/repo/missing",
    findContainersByPath: () => [],
    listDevContainers: () => [],
    execInContainer: () => {
      throw new Error("should not execute");
    },
  });

  const result = handleExecInContainer({ command: ["pwd"] });

  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /No running devcontainers found/);
});

test("handleExecInContainer honors explicit containerId without path resolution", serial, (t) => {
  let receivedArgs;

  restoreDeps(t, {
    getCurrentDirectory: () => {
      throw new Error("should not resolve cwd");
    },
    findContainersByPath: () => {
      throw new Error("should not resolve path");
    },
    listDevContainers: () => {
      throw new Error("should not list containers");
    },
    execInContainer: (...args) => {
      receivedArgs = args;
      return { stdout: "ok", stderr: "", exitCode: 0 };
    },
  });

  const result = handleExecInContainer({
    command: ["pwd"],
    containerId: "abc123def456",
    user: "root",
  });

  assert.equal(result.isError, false);
  assert.deepEqual(receivedArgs, ["abc123def456", ["pwd"], "root", undefined]);
});

test("handleExecInContainer reports explicit containerId rejection for non-devcontainers", serial, (t) => {
  restoreDeps(t, {
    getCurrentDirectory: () => {
      throw new Error("should not resolve cwd");
    },
    findContainersByPath: () => {
      throw new Error("should not resolve path");
    },
    listDevContainers: () => {
      throw new Error("should not list containers");
    },
    execInContainer: () => ({
      stdout: "",
      stderr: "Container is not a VS Code devcontainer",
      exitCode: 1,
    }),
  });

  const result = handleExecInContainer({
    command: ["pwd"],
    containerId: "abc123def456",
  });

  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /not a VS Code devcontainer/);
});
