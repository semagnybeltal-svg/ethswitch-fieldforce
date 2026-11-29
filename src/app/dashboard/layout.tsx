import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'EthSwitch FieldForce',
  description: 'EthSwitch Field Sales Monitoring, Attendance & Merchant Communication Portal',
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