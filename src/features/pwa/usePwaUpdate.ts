import { useCallback, useEffect, useRef, useState } from "react";
import { registerSW } from "virtual:pwa-register";

export interface PwaState {
  needRefresh: boolean;
  offlineReady: boolean;
  isOffline: boolean;
  applyUpdate(): void;
  dismissUpdate(): void;
  dismissOfflineReady(): void;
}

/**
 * Service Worker güncelleme bildirimi ve çevrimdışı durum takibi.
 *
 * Güncelleme kullanıcı onayıyla uygulanır; sayfa kendiliğinden yenilenmez.
 */
export function usePwaUpdate(): PwaState {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator === "undefined" ? false : navigator.onLine === false,
  );
  const updateRef = useRef<((reload?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    updateRef.current = registerSW({
      immediate: true,
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onOfflineReady() {
        setOfflineReady(true);
      },
      onRegisteredSW(_url, registration) {
        if (registration) {
          setInterval(() => {
            void registration.update();
          }, 60 * 60 * 1000);
        }
      },
    });

    const handleOnline = (): void => setIsOffline(false);
    const handleOffline = (): void => setIsOffline(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    void updateRef.current?.(true);
  }, []);

  const dismissUpdate = useCallback(() => setNeedRefresh(false), []);
  const dismissOfflineReady = useCallback(() => setOfflineReady(false), []);

  return { needRefresh, offlineReady, isOffline, applyUpdate, dismissUpdate, dismissOfflineReady };
}
