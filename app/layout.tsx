import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Tracker TransJakarta',
  description: 'Aplikasi pelacak rute transportasi umum',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      {/* suppressHydrationWarning wajib dipasang di sini 
        untuk mengabaikan suntikan kode dari extension browser seperti Grammarly
      */}
      <body suppressHydrationWarning className="min-h-full flex flex-col">
        {children}
      </body>
    </html>
  );
}