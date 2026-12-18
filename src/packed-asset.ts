import type { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Large assets (models and music) ship as their own small scripts, game-assets/<name>-<hash>.js, so
 * that no single file grows too big and the page still runs from file://, where fetching local files
 * is blocked but loading scripts is not. Their imports then give `packed:<script>#<type>` instead of
 * a URL; the development server serves plain URLs, which pass through unchanged.
 */
const PREFIX = 'packed:';
type PackedWindow = Window & { __packed?: Record<string, string> };
const urls = new Map<string, Promise<string>>();

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => {
      script.remove();
      resolve();
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`Súbor ${src} sa nepodarilo načítať.`));
    };
    document.head.append(script);
  });
}

async function unpack(reference: string) {
  const [src, type] = reference.slice(PREFIX.length).split('#');
  await loadScript(src);
  const packed = (window as PackedWindow).__packed ?? {};
  const base64 = packed[src];
  if (base64 === undefined) throw new Error(`Súbor ${src} neobsahuje očakávané dáta.`);
  delete packed[src];
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type }));
}

/** A URL the asset can be loaded from: the unpacked blob in a release build, otherwise the URL itself. */
export function assetUrl(url: string): Promise<string> {
  if (!url.startsWith(PREFIX)) return Promise.resolve(url);
  let pending = urls.get(url);
  if (!pending) {
    pending = unpack(url).catch((error: unknown) => {
      urls.delete(url);
      throw error;
    });
    urls.set(url, pending);
  }
  return pending;
}

export async function loadModel(loader: GLTFLoader, url: string): Promise<GLTF> {
  return loader.loadAsync(await assetUrl(url));
}

const playRequested = new WeakSet<HTMLAudioElement>();

/** An audio element whose source arrives once the asset is unpacked. Start it with `playAudio`. */
export function audioElement(url: string) {
  const audio = new Audio();
  void assetUrl(url).then(
    (src) => {
      audio.src = src;
      if (playRequested.has(audio)) void audio.play().catch(() => undefined);
    },
    (error: unknown) => console.warn('Hudbu sa nepodarilo načítať.', error),
  );
  return audio;
}

/** Plays the element now, or as soon as its source is ready. Rejected playback is left for a retry. */
export function playAudio(audio: HTMLAudioElement) {
  playRequested.add(audio);
  if (audio.src) void audio.play().catch(() => undefined);
}

/** Pauses the element and drops a pending request to start it. */
export function pauseAudio(audio: HTMLAudioElement) {
  playRequested.delete(audio);
  audio.pause();
}
