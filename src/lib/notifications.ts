/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const SOUND_PREF_KEY = 'oficinapro_notif_sound';
const VIBRATE_PREF_KEY = 'oficinapro_notif_vibrate';

export interface NotificationPrefs {
  sound: boolean;
  vibrate: boolean;
}

export function loadNotificationPrefs(): NotificationPrefs {
  if (typeof window === 'undefined') return { sound: true, vibrate: true };
  try {
    const rawSound = window.localStorage.getItem(SOUND_PREF_KEY);
    const rawVibrate = window.localStorage.getItem(VIBRATE_PREF_KEY);
    return {
      sound: rawSound === null ? true : rawSound === 'true',
      vibrate: rawVibrate === null ? true : rawVibrate === 'true',
    };
  } catch {
    return { sound: true, vibrate: true };
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, String(prefs.sound));
    window.localStorage.setItem(VIBRATE_PREF_KEY, String(prefs.vibrate));
  } catch {
    // Ignore storage errors
  }
}

let sharedAudioCtx: AudioContext | null = null;

/**
 * Toca um som curto e suave gerado via Web Audio API (sem arquivos externos).
 */
export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);

      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playTone(659.25, 0, 0.14); // E5
    playTone(880, 0.1, 0.22); // A5
  } catch {
    // Ignore audio errors when blocked by browser autoplay policy
  }
}

export function triggerNotificationVibration(): void {
  if (typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(200);
    }
  } catch {
    // Ignore unsupported devices
  }
}

export function triggerNewNotificationFeedback(): void {
  const prefs = loadNotificationPrefs();
  if (prefs.sound) {
    playNotificationChime();
  }
  if (prefs.vibrate) {
    triggerNotificationVibration();
  }
}
