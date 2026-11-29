import { useState } from 'react';

/**
 * Official EduFinix Academy brand logo component.
 * Displays the official logo placed at /edufinix-logo.png or /Logo.png.
 * Preserves natural aspect ratio with clean responsive styling.
 * Fallback to polished gradient financial-education crest if image is still loading or unplaced.
 */
export default function BrandLogo({ className = 'h-10 w-auto', variant = 'light' }) {
  const [loadFailed, setLoadFailed] = useState(false);
  const [imgSrc, setImgSrc] = useState('/edufinix-logo.png');

  function handleError() {
    if (imgSrc === '/edufinix-logo.png') {
      setImgSrc('/Logo.png');
    } else {
      setLoadFailed(true);
    }
  }

  if (loadFailed) {
    return (
      <div className={`flex items-center gap-2.5 font-bold tracking-tight ${className}`}>
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-brand-navy via-brand-teal to-brand-cyan shadow-sm text-white font-extrabold text-base ring-1 ring-white/20">
          E
        </div>
        <div className="flex flex-col leading-tight">
          <span className={`text-base font-extrabold tracking-wide ${variant === 'dark' ? 'text-brand-navy' : 'text-white'}`}>
            Edu<span className="text-brand-teal">Finix</span>
          </span>
          <span className={`text-[10px] font-semibold tracking-widest uppercase ${variant === 'dark' ? 'text-slate-500' : 'text-cyan-200'}`}>
            Academy
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      <img
        src={imgSrc}
        alt="EduFinix Academy"
        className={`${className} object-contain`}
        onError={handleError}
      />
    </div>
  );
}
