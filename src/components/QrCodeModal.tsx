/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { X, Download, ExternalLink } from 'lucide-react';
import type { MerchantRecord } from '@/types/database';

export default function QrCodeModal({
  merchant,
  onClose,
}: {
  merchant: MerchantRecord;
  onClose: () => void;
}) {
  const [dataUrl, setDataUrl] = useState('');
  const [resolveUrl, setResolveUrl] = useState('');

  useEffect(() => {
    const url = `${window.location.origin}/merchants/qr/${merchant.qr_token}`;
    QRCode.toDataURL(url, {
      width: 280,
      margin: 2,
      color: { dark: '#131826', light: '#FFFFFF' },
    }).then((generated) => {
      setResolveUrl(url);
      setDataUrl(generated);
    });
  }, [merchant.qr_token]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-major/60 p-4">
      <div className="w-full max-w-sm rounded-xl border-t-4 border-minor bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-bold text-major">{merchant.business_name}</h3>
            <p className="text-xs text-slate-500">Token: {merchant.qr_token}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-major">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="my-5 flex justify-center">
          {dataUrl ? (
            <img src={dataUrl} alt="Merchant QR Code" className="rounded-lg border border-slate-200" />
          ) : (
            <div className="h-64 w-64 animate-pulse rounded-lg bg-slate-100" />
          )}
        </div>

        <div className="flex flex-col gap-2">
          {dataUrl && (
            <a
              href={dataUrl}
              download={`ethswitch-qr-${merchant.qr_token}.png`}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-major px-4 py-2 text-sm font-semibold text-white hover:bg-major-dark"
            >
              <Download className="h-4 w-4" /> Download QR PNG
            </a>
          )}
          <Link
            href={`/merchants/qr/${merchant.qr_token}`}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-minor px-4 py-2 text-sm font-semibold text-minor-dark hover:bg-minor-soft"
          >
            <ExternalLink className="h-4 w-4" /> Open Merchant Record
          </Link>
        </div>
        <p className="mt-3 break-all text-center text-[11px] text-slate-400">{resolveUrl}</p>
      </div>
    </div>
  );
}