import type { AdsterraPlacementsConfig } from '../types';

/**
 * Default Adsterra placement configuration.
 * Values remain blank until configured via environment variables (VITE_ADSTERRA_*)
 * or via the Admin Panel -> Ad & Reward Settings (stored in SQLite).
 */
export const DEFAULT_ADSTERRA_CONFIG: AdsterraPlacementsConfig = {
  bannerKey: (import.meta.env.VITE_ADSTERRA_BANNER_KEY as string | undefined)?.trim() || '',
  bannerInvokeSrc: (import.meta.env.VITE_ADSTERRA_BANNER_SRC as string | undefined)?.trim() || '',
  bannerWidth: Number(import.meta.env.VITE_ADSTERRA_BANNER_WIDTH || 320) || 320,
  bannerHeight: Number(import.meta.env.VITE_ADSTERRA_BANNER_HEIGHT || 50) || 50,
  nativeContainerId:
    (import.meta.env.VITE_ADSTERRA_NATIVE_CONTAINER_ID as string | undefined)?.trim() || '',
  nativeScriptSrc: (import.meta.env.VITE_ADSTERRA_NATIVE_SRC as string | undefined)?.trim() || '',
  socialBarScriptSrc:
    (import.meta.env.VITE_ADSTERRA_SOCIAL_SRC as string | undefined)?.trim() || '',
};

export function resolveAdsterraConfig(
  serverConfig?: Partial<AdsterraPlacementsConfig> | null
): AdsterraPlacementsConfig {
  return {
    bannerKey: serverConfig?.bannerKey?.trim() || DEFAULT_ADSTERRA_CONFIG.bannerKey,
    bannerInvokeSrc:
      serverConfig?.bannerInvokeSrc?.trim() || DEFAULT_ADSTERRA_CONFIG.bannerInvokeSrc,
    bannerWidth: serverConfig?.bannerWidth || DEFAULT_ADSTERRA_CONFIG.bannerWidth || 320,
    bannerHeight: serverConfig?.bannerHeight || DEFAULT_ADSTERRA_CONFIG.bannerHeight || 50,
    nativeContainerId:
      serverConfig?.nativeContainerId?.trim() || DEFAULT_ADSTERRA_CONFIG.nativeContainerId,
    nativeScriptSrc:
      serverConfig?.nativeScriptSrc?.trim() || DEFAULT_ADSTERRA_CONFIG.nativeScriptSrc,
    socialBarScriptSrc:
      serverConfig?.socialBarScriptSrc?.trim() || DEFAULT_ADSTERRA_CONFIG.socialBarScriptSrc,
  };
}

export function isValidHttpsScriptUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidPlacementIdentifier(raw: string): boolean {
  return /^[a-zA-Z0-9_-]{4,96}$/.test(raw.trim());
}

/**
 * Safely extracts structured Adsterra placement fields from a pasted Adsterra snippet
 * without executing or storing raw HTML/inline script payloads.
 */
export function parseAdsterraSnippet(
  rawSnippet: string,
  placementType: 'banner' | 'native' | 'social'
): {
  scriptSrc?: string;
  bannerKey?: string;
  bannerWidth?: number;
  bannerHeight?: number;
  nativeContainerId?: string;
} {
  const srcMatch = rawSnippet.match(/src\s*=\s*["']([^"']+)["']/i);
  const candidateSrc = srcMatch?.[1]?.trim() || '';
  const scriptSrc = isValidHttpsScriptUrl(candidateSrc) ? candidateSrc : undefined;

  if (placementType === 'banner') {
    const keyMatch = rawSnippet.match(/['"]?key['"]?\s*:\s*['"]([a-zA-Z0-9_-]{4,96})['"]/);
    const widthMatch = rawSnippet.match(/['"]?width['"]?\s*:\s*(\d{2,4})/);
    const heightMatch = rawSnippet.match(/['"]?height['"]?\s*:\s*(\d{2,4})/);
    return {
      scriptSrc,
      bannerKey: keyMatch?.[1],
      bannerWidth: widthMatch ? Number(widthMatch[1]) : undefined,
      bannerHeight: heightMatch ? Number(heightMatch[1]) : undefined,
    };
  }

  if (placementType === 'native') {
    const idMatch = rawSnippet.match(/id\s*=\s*["']([a-zA-Z0-9_-]{4,96})["']/i);
    return {
      scriptSrc,
      nativeContainerId: idMatch?.[1],
    };
  }

  return { scriptSrc };
}
