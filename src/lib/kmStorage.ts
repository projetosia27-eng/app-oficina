/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from './supabase';

const MAX_DIMENSION = 1280;
const TARGET_MAX_BYTES = 200 * 1024; // 200 KB

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível ler a imagem selecionada.'));
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Falha ao comprimir a foto do painel.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

export async function compressPanelPhoto(file: File): Promise<Blob> {
  const img = await loadImageElement(file);
  const ratio = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * ratio));
  const height = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Navegador sem suporte a compressão de imagem.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.7;
  let blob = await canvasToJpegBlob(canvas, quality);

  while (blob.size > TARGET_MAX_BYTES && quality > 0.35) {
    quality = Math.max(0.35, Number((quality - 0.12).toFixed(2)));
    blob = await canvasToJpegBlob(canvas, quality);
  }

  return blob;
}

export async function uploadKmPhoto(params: {
  userId: string;
  veiculoId: string;
  blob: Blob;
}): Promise<string> {
  if (!supabase) throw new Error('Supabase não configurado.');
  const path = `${params.userId}/${params.veiculoId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('km-fotos').upload(path, params.blob, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function getKmPhotoSignedUrl(fotoPath: string): Promise<string | null> {
  if (!supabase || !fotoPath) return null;
  const cached = signedUrlCache.get(fotoPath);
  if (cached && cached.expiresAt > Date.now() + 30_000) {
    return cached.url;
  }

  const { data, error } = await supabase.storage
    .from('km-fotos')
    .createSignedUrl(fotoPath, 300); // 5 minutos (300s)

  if (error || !data?.signedUrl) return null;
  signedUrlCache.set(fotoPath, {
    url: data.signedUrl,
    expiresAt: Date.now() + 300_000,
  });
  return data.signedUrl;
}
