import assert from "node:assert/strict";
import test from "node:test";

import { handleGetContainerInfo, infoToolDeps } from "../dist/tools/info.js";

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
    Object.entries(overrides).map(([key]) => [key, infoToolDeps[key]])
  );

  Object.assign(infoToolDeps, overrides);
  t.after(() => {
    Object.assign(infoToolDeps, originals);
  });
}

test("handleGetContainerInfo requires explicit containerId when multiple containers are running", serial, (t) => {
  restoreDeps(t, {
    listDevContainers: () => [container, { ...container, id: "def456abc123", name: "project-b" }],
    getContainerInfo: () => {
      throw new Error("should not fetch info");
    },
  });

  const result = handleGetContainerInfo({});

  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /Provide containerId explicitly/);
});

test("handleGetContainerInfo returns the only running container when unambiguous", serial, (t) => {
  restoreDeps(t, {
    listDevContainers: () => [container],
    getContainerInfo: () => container,
  });

  const result = handleGetContainerInfo({});

  assert.equal(result.isError, undefined);
  assert.match(result.content[0].text, /Working Directory: \/workspace\/a/);
});

test("handleGetContainerInfo honors explicit containerId", serial, (t) => {
  let requestedId;

  restoreDeps(t, {
    listDevContainers: () => {
      throw new Error("should not list containers");
    },
    getContainerInfo: (containerId) => {
      requestedId = containerId;
      return container;
    },
  });

  const result = handleGetContainerInfo({ containerId: "abc123def456" });

  assert.equal(result.isError, undefined);
  assert.equal(requestedId, "abc123def456");
});

test("handleGetContainerInfo reports explicit containerId rejection for non-devcontainers", serial, (t) => {
  restoreDeps(t, {
    listDevContainers: () => {
      throw new Error("should not list containers");
    },
    getContainerInfo: () => {
      throw new Error("Container is not a VS Code devcontainer");
    },
  });

  const result = handleGetContainerInfo({ containerId: "abc123def456" });

  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /not a VS Code devcontainer/);
});
