/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Camera, Maximize2, X } from 'lucide-react';
import { getKmPhotoSignedUrl } from '../lib/kmStorage';

interface KmPhotoThumbProps {
  fotoPath: string;
  alt?: string;
}

export const KmPhotoThumb: React.FC<KmPhotoThumbProps> = ({
  fotoPath,
  alt = 'Foto do hodômetro',
}) => {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getKmPhotoSignedUrl(fotoPath)
      .then((signed) => {
        if (active) setUrl(signed);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fotoPath]);

  if (loading) {
    return (
      <div className="h-12 w-12 rounded-lg bg-slate-800 animate-pulse flex items-center justify-center shrink-0">
        <Camera className="h-4 w-4 text-slate-600" />
      </div>
    );
  }

  if (!url) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setLightboxOpen(true)}
        className="group relative h-12 w-12 rounded-lg overflow-hidden border border-slate-700 shrink-0 focus:outline-none focus:ring-2 focus:ring-orange-500"
        title="Ver foto em tamanho maior"
      >
        <img
          src={url}
          alt={alt}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
        <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
          <Maximize2 className="h-3.5 w-3.5 text-white" />
        </span>
      </button>

      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full rounded-2xl border border-slate-700 bg-[#141820] overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <span className="text-sm font-bold text-white">{alt}</span>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Fechar foto"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-2 bg-black flex items-center justify-center max-h-[80dvh]">
              <img
                src={url}
                alt={alt}
                referrerPolicy="no-referrer"
                className="max-h-[75dvh] max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
