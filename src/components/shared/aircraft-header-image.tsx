import { useState } from 'react';

import { cn } from '@/lib/cn';

export interface AircraftHeaderImageProps {
  tail: string;
  src?: string;
  alt?: string;
  className?: string;
}

/**
 * Renders a supplied aircraft profile or the aircraft identifier in a matte header panel.
 */
export function AircraftHeaderImage({
  tail,
  src,
  alt,
  className,
}: AircraftHeaderImageProps) {
  const [failedSource, setFailedSource] = useState<string | undefined>(undefined);
  const canRenderImage = Boolean(src) && failedSource !== src;

  return (
    <div
      className={cn(
        'flex min-h-40 items-center justify-center overflow-hidden rounded-lg border border-border bg-black px-4 py-3 sm:min-h-48',
        className,
      )}
    >
      {canRenderImage ? (
        <img
          alt={alt ?? `${tail} aircraft profile`}
          className="max-h-44 w-full object-contain sm:max-h-52"
          onError={() => setFailedSource(src)}
          src={src}
        />
      ) : (
        <span className="text-lg font-semibold tracking-[0.24em] text-foreground">
          {tail}
        </span>
      )}
    </div>
  );
}
