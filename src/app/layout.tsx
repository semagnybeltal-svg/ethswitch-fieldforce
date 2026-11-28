import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'EthSwitch FieldForce | Sales & QR Merchant Onboarding',
  description: 'Field sales attendance, location verification, and QR merchant registration for EthSwitch.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
