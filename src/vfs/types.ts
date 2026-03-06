export type VFSNodeType = 'file' | 'directory' | 'symlink';

export interface VFSNode {
  id: string;
  name: string;
  type: VFSNodeType;
  parentId: string | null;
  content?: string;
  permissions?: string; // Legacy string permissions
  mode: number; // POSIX mode (e.g., 0o755)
  uid: number;
  gid: number;
  symlinkTarget?: string;
  createdAt: number;
  updatedAt: number;
}
