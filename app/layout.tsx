import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CardPool — pool compartilhado',
  description: 'Coleção compartilhada de cartas de Pokémon TCG para duas pessoas',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
