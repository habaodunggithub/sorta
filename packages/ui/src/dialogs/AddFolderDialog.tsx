import { useState } from 'react';
import type { Albums, DeviceApi } from '../api';
import { Secondary } from '../components/Buttons';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { phoneWords, plural } from '../lib/labels';

interface Props {
  device: DeviceApi;
  /** A folder of the media library, or all of it for null. */
  onLibrary: (albumId: string | null) => void;
  /** The system's folder picker. */
  onFolder: () => void;
  /** Present when opened from "Manage sources". */
  onBack?: () => void;
  onClose: () => void;
}

/** The design's "Add a folder", offering what a phone has in place of sample folders. */
export function AddFolderDialog({ device, onLibrary, onFolder, onBack, onClose }: Props) {
  /** undefined: not asked; null: being read. */
  const [albums, setAlbums] = useState<Albums | null>();
  const words = phoneWords(device);

  const read = () => {
    setAlbums(null);
    device.albums().then(setAlbums, () => setAlbums({ problem: 'Could not read your albums' }));
  };

  if (albums === undefined) {
    return (
      <Modal heading="Add a folder" onClose={onClose}>
        <p>Sorta only looks inside folders you add. Nothing is deleted without confirmation.</p>
        <button className="sourcebtn" onClick={() => onLibrary(null)}>
          <Icon name="photo" /> {words.library}
        </button>
        <button className="sourcebtn" onClick={read}>
          <Icon name="similar" /> Choose an album
        </button>
        <button className="sourcebtn" onClick={onFolder}>
          <Icon name="folder" /> Choose a folder
        </button>
        {onBack && <Secondary onClick={onBack}>Back</Secondary>}
      </Modal>
    );
  }

  return (
    <Modal heading="Choose an album" onClose={onClose}>
      {albums === null && <p role="status">Reading your photo library…</p>}
      {albums && 'problem' in albums && <p role="status">{albums.problem}</p>}
      {albums && 'albums' in albums && (
        <>
          {albums.albums.length === 0 && <p>{words.noAlbums}</p>}
          {albums.albums.map((album) => (
            <button key={album.id} className="sourcebtn" onClick={() => onLibrary(album.id)}>
              <Icon name="photo" />
              <div>
                <strong>{album.name}</strong>
                <small>
                  {plural(album.count, 'file')}
                  {album.path !== album.name && ` · ${album.path}`}
                  {album.added && ' · Already added'}
                </small>
              </div>
            </button>
          ))}
          {albums.canShowMore && (
            <>
              <p>
                To list documents as well, such as those in Download, Android asks you to allow
                access to all files.
              </p>
              <Secondary onClick={() => void device.requestAllFiles().then(read)}>
                Show documents too
              </Secondary>
            </>
          )}
        </>
      )}
      <Secondary onClick={() => setAlbums(undefined)}>Back</Secondary>
    </Modal>
  );
}
