export interface AgentWorkspaceAdapterOptions {
  desktop: boolean;
  ensureWorkspace: () => Promise<boolean>;
  listWorkspaceFiles: (directory: string) => Promise<Array<{ name: string; dir: boolean }>>;
  readWorkspaceFile: (path: string) => Promise<string>;
  writeWorkspaceFile: (path: string, content: string) => Promise<void>;
  listNotePaths: () => Promise<string[]>;
  readNote: (path: string) => Promise<string | undefined>;
  writeNote: (path: string, content: string) => Promise<void>;
}

/** Workspace/notes I/O only. Approval and action idempotency remain outside. */
export function createAgentWorkspaceAdapter(options: AgentWorkspaceAdapterOptions) {
  return {
    async listFiles(directory: string): Promise<string> {
      if (options.desktop && await options.ensureWorkspace()) {
        const files = await options.listWorkspaceFiles(directory);
        return files.map((file) => file.dir ? file.name + "/" : file.name).join("\n") || "(empty)";
      }
      return (await options.listNotePaths()).join("\n") || "(no notes yet)";
    },
    async readFile(path: string): Promise<string> {
      if (options.desktop && await options.ensureWorkspace()) return options.readWorkspaceFile(path);
      return (await options.readNote(path)) ?? `No file at ${path}`;
    },
    async writeFile(path: string, content: string): Promise<void> {
      if (options.desktop && await options.ensureWorkspace()) {
        await options.writeWorkspaceFile(path, content);
      }
      await options.writeNote(path, content);
    },
  };
}
