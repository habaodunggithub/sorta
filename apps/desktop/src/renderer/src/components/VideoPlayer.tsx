import { useId, useRef, useState } from 'react';

interface Props {
  url: string;
  onError: () => void;
  onResolution?: (resolution: string) => void;
}

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** A play triangle cut from the same glass as the rest of the interface. */
function GlassTriangle() {
  const fill = useId();
  const sheen = useId();
  return (
    <svg className="playglyph" viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.96" />
          <stop offset="0.45" stopColor="#eafff5" stopOpacity="0.42" />
          <stop offset="0.72" stopColor="#bfe6d2" stopOpacity="0.38" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.82" />
        </linearGradient>
        <linearGradient id={sheen} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M9 7.2c0-2.3 2.5-3.7 4.5-2.5l13.2 8.6c1.9 1.2 1.9 4.2 0 5.4l-13.2 8.6c-2 1.2-4.5-.2-4.5-2.5z"
        transform="translate(0 0.6)"
        fill={`url(#${fill})`}
        stroke="#ffffff"
        strokeOpacity="0.92"
        strokeWidth="1.1"
      />
      <path
        d="M11.2 9.4c0-1.6 1.3-2.3 2.6-1.5l8.6 5.6c-3.8-.2-7.6.7-11.2 2.6z"
        fill={`url(#${sheen})`}
      />
    </svg>
  );
}

/**
 * Shows the first frame until the glass button is pressed, then plays with the
 * system controls. Nothing starts by itself.
 */
export function VideoPlayer({ url, onError, onResolution }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState<number>();
  const [playing, setPlaying] = useState(false);

  const loaded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const element = e.currentTarget;
    // Sound without a picture: this computer cannot decode the video track.
    if (!element.videoWidth) return onError();
    setDuration(element.duration);
    onResolution?.(`${element.videoWidth} × ${element.videoHeight}`);
  };

  const play = () => {
    const element = video.current!;
    element.currentTime = 0;
    element.muted = false;
    setPlaying(true);
    // Removing the card while it starts is not a failure.
    element.play().catch((error: Error) => error.name === 'NotSupportedError' && onError());
  };

  return (
    <>
      <video
        ref={video}
        src={`${url}#t=0.1`}
        preload="metadata"
        muted={!playing}
        controls={playing}
        playsInline
        onError={onError}
        onLoadedMetadata={loaded}
        onEnded={() => setPlaying(false)}
      />
      {!playing && (
        <button
          type="button"
          className="play"
          aria-label="Play video"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={play}
        >
          <GlassTriangle />
        </button>
      )}
      {!playing && duration !== undefined && Number.isFinite(duration) && (
        <span className="duration">{clock(duration)}</span>
      )}
    </>
  );
}
