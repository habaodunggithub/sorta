import { useEffect, useRef, useState } from 'react';

const carriesFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

/** True while files are dragged over the window; calls back with what is dropped. */
export function useFileDrop(onDrop: (files: File[]) => void): boolean {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const handler = useRef(onDrop);

  useEffect(() => {
    handler.current = onDrop;
  });

  useEffect(() => {
    const show = (value: number) => {
      depth.current = Math.max(0, value);
      setOver(depth.current > 0);
    };
    const enter = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      show(depth.current + 1);
    };
    const move = (e: DragEvent) => {
      if (carriesFiles(e)) e.preventDefault();
    };
    const leave = () => show(depth.current - 1);
    const drop = (e: DragEvent) => {
      e.preventDefault();
      show(0);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) handler.current(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', move);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', move);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return over;
}
