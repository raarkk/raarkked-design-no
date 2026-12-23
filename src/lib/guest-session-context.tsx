import { createContext, useContext } from 'react';
import type { AppLanguage } from './i18n';
import type { VisualIntensity } from './visual-intensity';
import type { DesignPreset, GuestDTO, SiteRuntimeStateDTO } from '../types/wedding';

export interface GuestSessionContextValue {
  guestProfile: GuestDTO | null;
  guestToken: string | null;
  runtimeState: SiteRuntimeStateDTO | null;
  totalPeopleInDb: number | null;
  language: AppLanguage;
  designPreset: DesignPreset;
  onChangeDesignPreset: (preset: DesignPreset) => void;
  /** How much atmosphere and motion the pages carry: Full, Medium, or Lowest. */
  visualIntensity: VisualIntensity;
  onChangeVisualIntensity: (level: VisualIntensity) => void;
  preloadEnabled: boolean;
  onTogglePreloadEnabled: (enabled: boolean) => void;
  preloadingActive: boolean;
  preloadProgress: number;
  preloadLastCompleted: boolean;
  triggerPreloadPages: (showOverlay?: boolean) => Promise<void>;
  openAvatarModal: () => void;
  onOpenAccount: () => void;
  onOpenPictures: () => void;
  onOpenChat: () => void;
  onOpenReport: () => void;
  onOpenServer: () => void;
  onOpenLiveSession: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  onSignOutGuest: () => void;
  onUpdateRuntimeState: (
    patch: Partial<SiteRuntimeStateDTO> & { triggerResetCountdown?: boolean }
  ) => Promise<void>;
}

const DEFAULT_CONTEXT: GuestSessionContextValue = {
  guestProfile: null,
  guestToken: null,
  runtimeState: null,
  totalPeopleInDb: null,
  language: 'en',
  designPreset: 'classic',
  onChangeDesignPreset: () => {},
  visualIntensity: 'full',
  onChangeVisualIntensity: () => {},
  preloadEnabled: true,
  onTogglePreloadEnabled: () => {},
  preloadingActive: false,
  preloadProgress: 100,
  preloadLastCompleted: false,
  triggerPreloadPages: async () => {},
  openAvatarModal: () => {},
  onOpenAccount: () => {},
  onOpenPictures: () => {},
  onOpenChat: () => {},
  onOpenReport: () => {},
  onOpenServer: () => {},
  onOpenLiveSession: () => {},
  onOpenTerms: () => {},
  onOpenPrivacy: () => {},
  onSignOutGuest: () => {},
  onUpdateRuntimeState: async () => {},
};

export const GuestSessionContext = createContext<GuestSessionContextValue>(DEFAULT_CONTEXT);

export function useGuestSession() {
  return useContext(GuestSessionContext);
}
