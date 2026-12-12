/** Stands in for the Electron bridge with the prototype's sample library. Runs in the page. */
export function installMockApi({ structures, empty }) {
  const day = (text) => new Date(text).getTime();
  const file = (name, mb, date, folderId, kind, art, nested = false) => ({
    id: art ? `${art}:${name}` : name,
    folderId,
    name,
    ext: kind === 'folder' ? '' : name.split('.').pop().toLowerCase(),
    kind,
    size: Math.round(mb * 1024 * 1024),
    modifiedMs: day(date),
    relativePath: nested ? `sub/${name}` : name,
  });
  const items = [
    file('IMG_2048.jpg', 4.2, '12 Dec 2026', 'Pictures', 'image', 'meadow'),
    file('alpine-trip.mp4', 84.6, '10 Dec 2026', 'Pictures', 'video', null, true),
    file('Project report.pdf', 12.8, '11 Dec 2026', 'Downloads', 'pdf'),
    file('Meeting notes.docx', 0.8, '08 Dec 2026', 'Documents', 'document'),
    file('ideas.txt', 0.02, '05 Dec 2026', 'Documents', 'text'),
    file('coast_013.jpg', 5.6, '04 Dec 2026', 'Pictures', 'image', 'coast', true),
    file('old-assets.zip', 64.4, '01 Dec 2026', 'Downloads', 'archive'),
    file('Dune_030.jpg', 3.7, '28 Nov 2026', 'Pictures', 'image', 'dune', true),
    file('night-walk.mp4', 43.5, '25 Nov 2026', 'Downloads', 'video'),
    file('Budget draft.pdf', 2.6, '21 Nov 2026', 'Documents', 'pdf'),
    ...[4.8, 5.2, 3.1, 4.0].map((mb, i) =>
      file(`DSC_082${i}.jpg`, mb, '15 Nov 2026', 'Pictures', 'image', `similar${i}`, true),
    ),
    ...[3.7, 4.1, 3.9].map((mb, i) =>
      file(`Sunset_00${i}.jpg`, mb, '09 Nov 2026', 'Pictures', 'image', 'dune', true),
    ),
    file('voice memo.m4a', 2.4, '13 Nov 2026', 'Documents', 'audio'),
    file('scan.heic', 3.8, '14 Nov 2026', 'Downloads', 'image'),
    file('locked archive.zip', 22, '12 Nov 2026', 'Downloads', 'archive'),
    file('Old project', 20.3, '06 Dec 2026', 'Documents', 'folder'),
  ];
  const folders = ['Pictures', 'Downloads', 'Documents'].map((name) => ({
    id: name,
    name,
    path: `/sample/${name}`,
    available: true,
    subfolders: true,
  }));
  const session = { decisions: {}, skippedGroupIds: [], history: [] };
  const snapshot = empty ? { folders: [], items: [], session } : { folders, items, session };
  const print = (value) => ({
    width: 400,
    height: 300,
    hash: [value, value],
    gray: Array(1024).fill(value),
    color: Array(192).fill(value),
  });
  const groupOf = (name) => (name.startsWith('DSC') ? 0 : name.startsWith('Sunset') ? 200 : null);
  const listing = (id) =>
    structures[id]
      ? {
          name: id,
          type: id.endsWith('.zip') ? 'zip' : 'folder',
          entries: structures[id],
          note: '',
        }
      : null;

  window.sorta = {
    load: async () => snapshot,
    cancelScan: async () => {},
    addFolder: async () => ({ status: 'cancelled' }),
    addDroppedFolder: async () => ({ status: 'cancelled' }),
    removeFolder: async () => snapshot,
    setSubfolders: async () => {},
    commit: async () => {},
    undo: async () => {},
    resetSession: async () => snapshot,
    clearCache: async () => {},
    preflight: async () => [],
    confirmRemoval: async () => ({ results: [], snapshot }),
    openTrash: async () => true,
    showInFolder: async () => true,
    openWithApps: async () => ({ apps: [] }),
    openWith: async () => null,
    readText: async (id) =>
      id === 'ideas.txt'
        ? '# Ideas for a simpler day\n\n01. Clear the unnecessary.\n02. Keep what matters.\n' +
          '03. Make room for new things.\n\n// draft · local notes'
        : '',
    exactDuplicates: async () => [],
    fingerprints: async (ids) =>
      Object.fromEntries(
        ids.flatMap((id) => {
          const value = groupOf(id.split(':')[1] ?? id);
          return value === null ? [] : [[id, print(value)]];
        }),
      ),
    saveFingerprint: async () => {},
    inspectItem: async (id) => listing(id),
    inspectPick: async () => null,
    fileUrl: (id) => `/sample/${encodeURIComponent(id.split(':')[0])}`,
    onScanProgress: () => () => {},
    onRemovalProgress: () => () => {},
  };
}
