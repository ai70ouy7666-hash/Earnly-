import { useEffect, useRef, useState } from 'react';
import { Eye, Layers } from 'lucide-react';
import { isValidHttpsScriptUrl, isValidPlacementIdentifier } from '../config/adsterra';

declare global {
  interface Window {
    atOptions?: {
      key: string;
      format: 'iframe';
      height: number;
      width: number;
      params: Record<string, unknown>;
    };
  }
}

export type AdsterraPlacementKind = 'banner' | 'native' | 'social';

interface AdsterraContainerProps {
  kind: AdsterraPlacementKind;
  title: string;
  subtitle: string;
  scriptSrc: string;
  placementKey?: string;
  containerId?: string;
  width?: number;
  height?: number;
  adsEnabled: boolean;
}

export function AdsterraContainer({
  kind,
  title,
  subtitle,
  scriptSrc,
  placementKey = '',
  containerId = '',
  width = 320,
  height = 50,
  adsEnabled,
}: AdsterraContainerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [loadState, setLoadState] = useState<'unconfigured' | 'loading' | 'loaded' | 'error'>(
    'unconfigured'
  );

  const hasValidScript = isValidHttpsScriptUrl(scriptSrc);
  const hasValidBannerKey = kind !== 'banner' || isValidPlacementIdentifier(placementKey);
  const hasValidNativeId = kind !== 'native' || isValidPlacementIdentifier(containerId);
  const isConfigured = adsEnabled && hasValidScript && hasValidBannerKey && hasValidNativeId;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    // Reset container cleanly on each effect cycle
    host.replaceChildren();

    if (!isConfigured) {
      setLoadState('unconfigured');
      return;
    }

    setLoadState('loading');
    let cancelled = false;

    const wrapper = document.createElement('div');
    wrapper.className = 'w-full flex flex-col items-center justify-center overflow-hidden';

    if (kind === 'native' && containerId) {
      const nativeSlot = document.createElement('div');
      nativeSlot.id = containerId.trim();
      nativeSlot.className = 'w-full';
      wrapper.appendChild(nativeSlot);
    }

    if (kind === 'banner' && placementKey) {
      window.atOptions = {
        key: placementKey.trim(),
        format: 'iframe',
        height: Math.max(30, Math.min(800, height)),
        width: Math.max(120, Math.min(1200, width)),
        params: {},
      };
    }

    const scriptEl = document.createElement('script');
    scriptEl.type = 'text/javascript';
    scriptEl.async = true;
    scriptEl.setAttribute('data-cfasync', 'false');
    scriptEl.src = scriptSrc.trim();

    scriptEl.onload = () => {
      if (!cancelled) {
        setLoadState('loaded');
      }
    };
    scriptEl.onerror = () => {
      if (!cancelled) {
        setLoadState('error');
      }
    };

    wrapper.appendChild(scriptEl);
    host.appendChild(wrapper);

    return () => {
      cancelled = true;
      if (kind === 'banner') {
        delete window.atOptions;
      }
      host.replaceChildren();
    };
  }, [isConfigured, kind, scriptSrc, placementKey, containerId, width, height]);

  return (
    <section
      aria-label={title}
      className="bg-white rounded-[22px] border border-[#EFE4E6] shadow-sm p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#FDF0F2] border border-[#F8D5DA] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4 text-[#DC1D2D]" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm text-[#1A181B] truncate">{title}</h3>
            <p className="text-[11px] text-[#6B6469] truncate">{subtitle}</p>
          </div>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
            !adsEnabled
              ? 'bg-[#FFF1F2] text-[#9F1239]'
              : loadState === 'loaded'
                ? 'bg-[#F0FDF4] text-[#166534]'
                : isConfigured
                  ? 'bg-[#FDF0F2] text-[#DC1D2D]'
                  : 'bg-[#F3F4F6] text-[#4B5563]'
          }`}
        >
          {!adsEnabled
            ? 'Paused'
            : loadState === 'loaded'
              ? 'Live Adsterra'
              : isConfigured
                ? 'Loading'
                : 'Not Configured'}
        </span>
      </div>

      {/* Dedicated non-React DOM host where Adsterra script mounts and cleans up safely */}
      <div
        ref={hostRef}
        className={isConfigured ? 'min-h-[60px] flex items-center justify-center' : 'hidden'}
      />

      {!isConfigured && (
        <div className="rounded-2xl bg-[#FCFAFB] border border-dashed border-[#E7DDE0] p-4 text-center space-y-1.5">
          <div className="w-9 h-9 rounded-xl bg-[#FDF0F2] text-[#DC1D2D] flex items-center justify-center mx-auto">
            <Eye className="w-4 h-4" />
          </div>
          <div className="text-xs font-semibold text-[#1A181B]">
            {adsEnabled ? 'Adsterra Unit Ready for Configuration' : 'Adsterra Display Paused'}
          </div>
          <p className="text-[11px] text-[#6B6469]">
            {adsEnabled
              ? 'Add this Adsterra placement URL in the Admin Panel (Ad & Reward Settings) or src/config/adsterra.ts.'
              : 'Administrator has paused advertisement display.'}
          </p>
        </div>
      )}

      {isConfigured && loadState === 'error' && (
        <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-[11px] text-[#92400E]">
          Ad script could not load in this browser context (for example due to a preview sandbox or ad blocker).
        </div>
      )}
    </section>
  );
}
