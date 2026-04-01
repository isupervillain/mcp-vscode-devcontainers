export interface ContainerInfo {
  id: string;
  name: string;
  workspacePath: string;
  workdir: string;
  user: string;
  status: string;
  configPath: string;
  image: string;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface ContainerInspect {
  Id: string;
  Name: string;
  Config: {
    User: string;
    WorkingDir?: string;
    Labels: Record<string, string>;
    Image: string;
  };
  State: {
    Status: string;
    Running: boolean;
  };
  Mounts: Array<{
    Source: string;
    Destination: string;
    Type: string;
  }>;
}

export interface MCPConfig {
  defaultUser?: string;
  workingDirPrefix?: string;
}
