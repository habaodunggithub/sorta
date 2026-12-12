import { useMemo, useState, type CSSProperties } from 'react';
import type { Listing } from '../../../shared/api';
import { Secondary } from '../components/Buttons';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import type { IconName } from '../design/icons';
import { buildTree, findNode, prettyBytes, type TreeNode } from '../lib/tree';

const MAX_ROWS = 3000;

const iconFor = (node: TreeNode): IconName => {
  if (node.directory) return 'folder';
  if (/\.(jpg|jpeg|png|webp|gif)$/i.test(node.name)) return 'photo';
  return /\.zip$/i.test(node.name) ? 'archive' : 'file';
};

interface Props {
  /** undefined while reading; null before anything was picked. */
  listing: Listing | null | undefined;
  onPick: (type: Listing['type']) => void;
  onClose: () => void;
}

export function InspectorDialog({ listing, onPick, onClose }: Props) {
  const tree = useMemo(() => buildTree(listing?.entries ?? []), [listing]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const name = listing?.name ?? 'Browse a local container';
  const search = query.trim().toLowerCase();
  const matches = (node: TreeNode): boolean =>
    !search ||
    node.path.toLowerCase().includes(search) ||
    [...node.children.values()].some(matches);

  const rows: { node: TreeNode; level: number; open: boolean }[] = [];
  let truncated = false;
  const walk = (node: TreeNode, level: number) => {
    const children = [...node.children.values()].sort(
      (a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name),
    );
    for (const child of children) {
      if (!matches(child)) continue;
      if (rows.length >= MAX_ROWS) {
        truncated = true;
        return;
      }
      const open = child.directory && (search !== '' || expanded.has(child.path));
      rows.push({ node: child, level, open });
      if (open) walk(child, level + 1);
    }
  };
  walk(tree.root, 0);

  const expandAll = () => {
    const all = new Set<string>();
    const visit = (node: TreeNode) => {
      if (node.directory && node.path) all.add(node.path);
      node.children.forEach(visit);
    };
    visit(tree.root);
    setExpanded(all);
  };

  const press = (node: TreeNode) => {
    setSelected(node.path);
    if (!node.directory) return;
    const next = new Set(expanded);
    if (!next.delete(node.path)) next.add(node.path);
    setExpanded(next);
  };

  const current = findNode(tree, selected) ?? tree.root;
  const atRoot = current === tree.root;
  const details: [string, string | number][] = [
    [
      'Type',
      current.directory ? 'Folder' : (current.name.split('.').pop() || 'File').toUpperCase(),
    ],
    ['Size', prettyBytes(current.size)],
    ['Path', atRoot ? name : current.path],
  ];
  if (current.directory) details.push(['Direct entries', current.children.size]);
  if (current.compressed !== undefined) {
    details.push(['Compressed', prettyBytes(current.compressed)]);
  }
  if (current.encrypted) details.push(['Encryption', 'Encrypted entry']);

  return (
    <Modal
      heading={name}
      icon={<Icon name={listing?.type === 'zip' ? 'archive' : 'folder'} />}
      className="structure-modal"
      onClose={onClose}
    >
      <div className="structure-sub">
        <p>
          {tree.files} files · {tree.folders} folders · {prettyBytes(tree.root.size)} uncompressed
        </p>
        <span className="structure-badge">
          {listing?.type === 'zip' ? 'ZIP archive' : 'Local folder'} · Read-only
        </span>
      </div>
      <div className="structure-layout">
        <div className="structure-panel">
          <label className="structure-search">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Search contents"
              placeholder="Search contents…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="structure-tools">
            <Secondary onClick={expandAll}>Expand all</Secondary>
            <Secondary onClick={() => setExpanded(new Set())}>Collapse all</Secondary>
          </div>
          {listing?.note && (
            <div role="status" className="structure-status">
              {listing.note}
            </div>
          )}
          <div className="structure-tree" aria-label="Contents">
            {rows.map(({ node, level, open }) => (
              <button
                key={node.path}
                className="tree-row"
                style={{ '--level': level } as CSSProperties}
                aria-current={selected === node.path}
                aria-expanded={node.directory ? open : undefined}
                title={node.path}
                onClick={() => press(node)}
              >
                <span className="tree-chevron">{node.directory && <Icon name="chev" />}</span>
                <Icon name={iconFor(node)} />
                <span className="tree-name">{node.name}</span>
                {!node.directory && <span className="tree-size">{prettyBytes(node.size)}</span>}
              </button>
            ))}
            {!rows.length && (
              <p className="structure-status">
                {search
                  ? 'No matching entries.'
                  : listing === undefined
                    ? 'Reading directory…'
                    : 'No entries to display.'}
              </p>
            )}
            {truncated && (
              <p className="structure-status">
                Showing up to 3,000 entries. Search to narrow results.
              </p>
            )}
          </div>
        </div>
        <aside className="structure-detail">
          <h4>
            <Icon name={current.directory ? 'folder' : 'file'} /> {atRoot ? name : current.name}
          </h4>
          {details.map(([label, value]) => (
            <div key={label} className="meta-row">
              <span>{label}</span>
              <b>{value}</b>
            </div>
          ))}
          <p className="demo-label">
            Read-only structure. No extraction or changes to the original data.
          </p>
        </aside>
      </div>
      <div className="structure-footer">
        <small>Local metadata only · never uploaded.</small>
        <div className="structure-tools">
          <Secondary onClick={() => onPick('folder')}>
            <Icon name="folder" /> Open folder
          </Secondary>
          <Secondary onClick={() => onPick('zip')}>
            <Icon name="archive" /> Open ZIP
          </Secondary>
        </div>
      </div>
    </Modal>
  );
}
