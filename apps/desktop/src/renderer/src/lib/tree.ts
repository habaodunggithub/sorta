import type { ContainerEntry } from '../../../shared/api';

export interface TreeNode {
  name: string;
  path: string;
  directory: boolean;
  size: number;
  compressed?: number;
  encrypted?: boolean;
  children: Map<string, TreeNode>;
}

export interface Tree {
  root: TreeNode;
  files: number;
  folders: number;
}

const MAX_DEPTH = 100;

const node = (name: string, path: string, directory: boolean): TreeNode => ({
  name,
  path,
  directory,
  size: 0,
  children: new Map(),
});

/** Builds the tree shown by the inspector. Paths that try to climb out are dropped. */
export function buildTree(entries: readonly ContainerEntry[]): Tree {
  const root = node('', '', true);
  for (const entry of entries) {
    const parts = entry.path
      .replace(/\\/g, '/')
      .split('/')
      .filter((part) => part && part !== '.');
    if (!parts.length || parts.includes('..') || parts.length > MAX_DEPTH) continue;
    let current = root;
    for (const [i, name] of parts.entries()) {
      const last = i === parts.length - 1;
      const directory = !last || entry.directory;
      let child = current.children.get(name);
      if (!child) {
        child = node(name, parts.slice(0, i + 1).join('/'), directory);
        if (last) {
          Object.assign(child, {
            size: entry.size,
            compressed: entry.compressed,
            encrypted: entry.encrypted,
          });
        }
        current.children.set(name, child);
      } else if (directory) {
        child.directory = true;
      }
      current = child;
    }
  }

  let files = 0;
  let folders = 0;
  const total = (item: TreeNode): number => {
    if (!item.directory) {
      files += 1;
      return item.size;
    }
    if (item.path) folders += 1;
    item.size = [...item.children.values()].reduce((sum, child) => sum + total(child), 0);
    return item.size;
  };
  total(root);
  return { root, files, folders };
}

export function findNode(tree: Tree, path: string): TreeNode | undefined {
  let current: TreeNode | undefined = tree.root;
  for (const part of path.split('/').filter(Boolean)) current = current?.children.get(part);
  return current;
}

export function prettyBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
