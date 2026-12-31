import React, { useState, useEffect, useRef } from 'react';
import { cn } from '../lib/utils';

interface ProgressiveImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  category?: 'tech' | 'space' | 'crypto';
  className?: string;
}

const FALLBACK_URLS = {
  tech: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&q=80&w=600',
  space: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&q=80&w=600',
  crypto: 'https://images.unsplash.com/photo-1621761191319-c6fb62004040?auto=format&fit=crop&q=80&w=600',
};

const THEME_GLOWS = {
  tech: 'from-blue-950/35 via-cyan-950/20 to-[#080808]',
  space: 'from-purple-950/35 via-pink-950/20 to-[#080808]',
  crypto: 'from-amber-950/35 via-orange-950/20 to-[#080808]',
};

export const ProgressiveImage: React.FC<ProgressiveImageProps> = ({
  src,
  alt,
  category = 'tech',
  className,
  loading = 'eager',
  ...props
}) => {
  const imgRef = useRef<HTMLImageElement>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [errorOccurred, setErrorOccurred] = useState(false);
  const [retryWithFallback, setRetryWithFallback] = useState(false);
  const [currentSrc, setCurrentSrc] = useState(src);

  useEffect(() => {
    setErrorOccurred(false);
    setRetryWithFallback(false);
    setCurrentSrc(src);

    // If the image is already decoded in cache, reveal immediately with no flash
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setIsLoaded(true);
    } else {
      setIsLoaded(false);
    }
  }, [src]);

  const handleImageError = () => {
    if (!retryWithFallback) {
      setRetryWithFallback(true);
      setCurrentSrc(FALLBACK_URLS[category] || FALLBACK_URLS.tech);
    } else {
      setErrorOccurred(true);
    }
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#080808] select-none">
      {/* Subtle shimmer placeholder (no jarring text or spinner) */}
      {!isLoaded && !errorOccurred && (
        <div
          aria-hidden="true"
          className={cn(
            'absolute inset-0 z-10 bg-gradient-to-tr animate-pulse',
            THEME_GLOWS[category]
          )}
        />
      )}

      {/* Error Fallback */}
      {errorOccurred && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-gradient-to-tr from-red-950/20 to-[#0c0c0c] p-4">
          <span className="text-[10px] tracking-wider uppercase text-white/50 font-medium text-center">
            {alt}
          </span>
        </div>
      )}

      <img
        ref={imgRef}
        src={currentSrc}
        alt={alt}
        className={cn(
          'w-full h-full object-cover transition-opacity duration-300 ease-out',
          isLoaded ? 'opacity-100' : 'opacity-0',
          className
        )}
        onLoad={() => setIsLoaded(true)}
        onError={handleImageError}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        {...props}
      />
    </div>
  );
};
