import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['node:sqlite', '@libsql/client', 'libsql'],
  // O catálogo é lido em tempo de execução: precisa ir junto no deploy.
  outputFileTracingIncludes: { '/api/*': ['./data/catalog.db'], '/api/**': ['./data/catalog.db'] },
  outputFileTracingExcludes: { '/*': ['./data/pool.db*'], '/api/**': ['./data/pool.db*'] },
};

export default nextConfig;
