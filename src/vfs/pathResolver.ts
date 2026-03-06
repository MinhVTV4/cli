import { vfsCore } from './core';
import { VFSNode } from './types';

export async function resolvePath(path: string, cwdId: string, followLastSymlink: boolean = true, depth: number = 0): Promise<VFSNode | null> {
  if (depth > 10) return null; // Too many symlinks

  if (path === '/') return await vfsCore.getNode('root') || null;

  const parts = path.split('/').filter(p => p !== '');
  let currentId = path.startsWith('/') ? 'root' : cwdId;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part === '.') continue;
    
    const current = await vfsCore.getNode(currentId);
    if (!current || current.type !== 'directory') return null;

    if (part === '..') {
      if (current.parentId) {
        currentId = current.parentId;
      }
      continue;
    }

    const child = await vfsCore.getChildByName(currentId, part);
    if (!child) return null;

    if (child.type === 'symlink' && child.symlinkTarget) {
      if (i === parts.length - 1 && !followLastSymlink) {
        currentId = child.id;
        break;
      }

      // Resolve symlink target relative to the directory containing the symlink
      const targetNode = await resolvePath(child.symlinkTarget, currentId, true, depth + 1);
      if (!targetNode) return null; // Broken symlink
      currentId = targetNode.id;
    } else {
      currentId = child.id;
    }
  }

  return await vfsCore.getNode(currentId) || null;
}

export async function getAbsolutePath(nodeId: string): Promise<string> {
  if (nodeId === 'root') return '/';
  
  const parts: string[] = [];
  let currentId: string | null = nodeId;
  
  while (currentId && currentId !== 'root') {
    const node = await vfsCore.getNode(currentId);
    if (!node) break;
    parts.unshift(node.name);
    currentId = node.parentId;
  }
  
  return '/' + parts.join('/');
}
