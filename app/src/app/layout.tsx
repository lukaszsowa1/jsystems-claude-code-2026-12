import type { Metadata } from 'next';
import { Poppins } from 'next/font/google';
import { Header } from '@/components/layout/Header';
import { getConfig } from '@/server/config';
import './globals.css';

const poppins = Poppins({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-poppins',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Hardware Service Decision Copilot',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Server component: the business date comes from server config, never from the client.
  const { businessDate } = getConfig();
  return (
    <html lang="pl" className={poppins.variable}>
      <body>
        <Header businessDate={businessDate} />
        <main id="content" className="min-h-[calc(100vh-88px)] bg-background-light">
          <div className="mx-auto max-w-[1440px] px-6 py-6">{children}</div>
        </main>
      </body>
    </html>
  );
}
