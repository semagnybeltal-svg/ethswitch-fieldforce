import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'EthSwitch FieldForce',
  description: 'EthSwitch Field Sales Monitoring, Attendance & Merchant Communication Portal',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'FieldForce',
  },
  icons: {
    icon: '/ethswitch-logo.png',
    apple: '/ethswitch-logo.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#131826',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-major antialiased">
        {children}
      </body>
    </html>
  );
}