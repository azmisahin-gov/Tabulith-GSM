import type { ReactNode } from "react";
import type { PwaState } from "../features/pwa/usePwaUpdate";

export function UpdateBanner(props: { pwa: PwaState }): ReactNode {
  const { pwa } = props;
  if (!pwa.needRefresh && !pwa.offlineReady) return null;

  return (
    <div className="toast" role="status" aria-live="polite">
      <div>
        {pwa.needRefresh ? (
          <>
            <strong>Yeni sürüm hazır.</strong> Güncellemek için sayfayı yenileyin. Açık inceleme
            verileri yenileme sırasında kaybolur.
          </>
        ) : (
          <>
            <strong>Çevrimdışı kullanıma hazır.</strong> Uygulama kabuğu önbelleğe alındı; rapor
            üretimi bağlantı olmadan da çalışır.
          </>
        )}
      </div>
      <div className="toast__actions">
        {pwa.needRefresh ? (
          <button type="button" onClick={pwa.applyUpdate}>
            Güncelle
          </button>
        ) : null}
        <button
          type="button"
          onClick={pwa.needRefresh ? pwa.dismissUpdate : pwa.dismissOfflineReady}
        >
          Kapat
        </button>
      </div>
    </div>
  );
}
