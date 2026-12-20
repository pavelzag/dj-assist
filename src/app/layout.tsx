import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'DJ Assist',
};

// Resolve the saved theme before first paint so light-mode users don't see a
// dark flash. Mirrors applyTheme() in components/features/theme.ts.
const themeBootScript = `(function(){try{var p=JSON.parse(localStorage.getItem('dj-assist-preferences')||'{}').theme;var t=p==='light'||p==='dark'?p:(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='dark';}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
