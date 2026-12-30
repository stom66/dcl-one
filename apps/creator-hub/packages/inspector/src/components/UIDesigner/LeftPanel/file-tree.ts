export interface FolderNode {
  /** Scene-relative folder path, unique in the tree. */
  path: string;
  /** Path from the parent row; folders that only hold one folder share its row. */
  label: string;
  folders: FolderNode[];
  files: string[];
}

export const fileLabel = (filename: string): string => filename.split('/').pop() ?? filename;

function compact(node: FolderNode): FolderNode {
  const folders = node.folders.map(compact).sort((a, b) => a.label.localeCompare(b.label));
  if (node.files.length === 0 && folders.length === 1) {
    return { ...folders[0], label: `${node.label}/${folders[0].label}` };
  }
  return { ...node, folders, files: [...node.files].sort((a, b) => a.localeCompare(b)) };
}

/** Group scene-relative file paths into folders. */
export function buildFileTree(filenames: readonly string[]): FolderNode[] {
  const top: FolderNode = { path: '', label: '', folders: [], files: [] };
  for (const filename of filenames) {
    let node = top;
    for (const part of filename.split('/').slice(0, -1)) {
      let next = node.folders.find(f => f.label === part);
      if (!next) {
        const path = node.path ? `${node.path}/${part}` : part;
        next = { path, label: part, folders: [], files: [] };
        node.folders.push(next);
      }
      node = next;
    }
    node.files.push(filename);
  }
  return top.folders.map(compact);
}
