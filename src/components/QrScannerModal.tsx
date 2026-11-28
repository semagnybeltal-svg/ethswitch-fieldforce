'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X, Search } from 'lucide-react';

export default function QrScannerModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [manualInput, setManualInput] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<{ clear: () => Promise<void> } | null>(null);

  function goToToken(raw: string) {
    const cleaned = raw.trim();
    const match = cleaned.match(/\/merchants\/qr\/([a-zA-Z0-9_-]+)/);
    const token = match ? match[1] : cleaned;
    if (!token) return;
    onClose();
    router.push(`/merchants/qr/${encodeURIComponent(token)}`);
  }

  useEffect(() => {
    let active = true;
    async function startScanner() {
      try {
        const { Html5QrcodeScanner } = await import('html5-qrcode');
        if (!active) return;
        const scanner = new Html5QrcodeScanner(
          'qr-reader-container',
          { fps: 10, qrbox: { width: 220, height: 220 } },
          false
        );
        scannerRef.current = scanner;
        scanner.render(
          (decodedText) => {
            scanner.clear().catch(() => {});
            const match = decodedText.trim().match(/\/merchants\/qr\/([a-zA-Z0-9_-]+)/);
            const token = match ? match[1] : decodedText.trim();
            if (token) {
              onClose();
              router.push(`/merchants/qr/${encodeURIComponent(token)}`);
            }
          },
          () => {}
        );
      } catch {
        setCameraError('Camera unavailable. Paste the QR token or link below.');
      }
    }
    void startScanner();
    return () => {
      active = false;
      scannerRef.current?.clear().catch(() => {});
    };
  }, [onClose, router]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">Scan Merchant QR</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div id="qr-reader-container" className="overflow-hidden rounded-lg" />
        {cameraError && <p className="mt-2 text-xs text-minor-dark">{cameraError}</p>}

        <form
          onSubmit={(e) => { e.preventDefault(); goToToken(manualInput); }}
          className="mt-4 flex gap-2 border-t border-slate-100 pt-4"
        >
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Paste QR token or URL..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-major focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-major px-3 py-2 text-sm font-semibold text-white hover:bg-major-dark"
          >
            <Search className="h-4 w-4" /> Go
          </button>
        </form>
      </div>
    </div>
  );
}
