# CardPool

Pool (coleção) compartilhado de cartas de Pokémon TCG para duas pessoas: cada uma entra
com nome + PIN e pode adicionar/remover quantidades, com histórico de quem alterou o quê.

Projeto separado do DeckForge, mas usa o **catálogo de cartas** gerado a partir do banco
dele (busca por nome em inglês ou português, imagens, set e preço).

## Como funciona

- **Catálogo** (`data/catalog.db`): somente leitura, 21.432 cartas. Gerado pelo script
  `npm run catalog` a partir do banco do DeckForge.
- **Pool** (`data/pool.db`): gravável, com usuários, coleção e histórico.
- **Login**: nome + PIN (scrypt). Sessão em cookie HttpOnly assinado (HMAC).
- **Edições**: cada carta pode ter várias impressões (sets). A busca mostra a mais recente
  e permite escolher a edição ao clicar na carta; cada edição é contada separadamente.
- **Atualização**: a tela consulta o pool a cada 5 segundos — as duas pessoas veem as
  mudanças quase em tempo real.

## Rodar localmente

```bash
npm install
npm run dev -- -p 3001
```

Abra http://localhost:3001.

Por padrão existem dois usuários de teste:

| Nome | PIN |
|---|---|
| Jogador 1 | 1234 |
| Jogador 2 | 5678 |

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `POOL_USERS` | `Jogador 1:1234,Jogador 2:5678` | Usuários iniciais (`Nome:PIN,Nome:PIN`) |
| `SESSION_SECRET` | valor de dev | Segredo do cookie de sessão |
| `POOL_DB` | `data/pool.db` | Banco gravável do pool |
| `CATALOG_DB` | `data/catalog.db` | Catálogo somente leitura |

> Os usuários são criados **uma única vez**, na primeira inicialização. Mudar
> `POOL_USERS` depois não altera PINs já gravados.

## Gerar/atualizar o catálogo

```bash
# usa o banco do DeckForge (ajuste o caminho se preciso)
DECKFORGE_DB=C:/caminho/pokebot.db npm run catalog
```

O resultado (`data/catalog.db`, ~4 MB) é versionado para o deploy funcionar sem o
DeckForge.

## Deploy (Railway, com volume)

1. Suba este repositório no GitHub.
2. No Railway: **New Project → Deploy from GitHub repo**.
3. Adicione um **Volume** montado em `/data`.
4. Configure as variáveis:
   - `POOL_USERS=Lucas:1234,Ana:5678`
   - `SESSION_SECRET=<string aleatória longa>`
   - `POOL_DB=/data/pool.db`
5. Deploy. O start padrão é `npm start` (Next usa a `PORT` do Railway).

O catálogo fica na imagem; só o `pool.db` precisa do volume.

### Alternativas

- **Fly.io**: mesmo modelo (volume em `/data`, `POOL_DB=/data/pool.db`).
- **Render**: funciona, mas o disco persistente é pago.
- **Vercel**: não serve como está (filesystem somente leitura, sem SQLite). Exigiria
  migrar catálogo + pool para Postgres.

## Segurança

- Defina `SESSION_SECRET` em produção (o padrão é apenas para desenvolvimento).
- O cookie é `Secure` quando `NODE_ENV=production` — use HTTPS (Railway já fornece).
- Não há cadastro público: só os usuários do `POOL_USERS` entram.
- Para trocar PINs, apague as linhas de `users` no volume e reinicie (ou recrie o volume).

## Estrutura

```
app/
  login/            tela de entrada
  api/login         autenticação (cookie)
  api/users         nomes disponíveis
  api/search        busca no catálogo (com qtd atual e nº de edições)
  api/printings     edições (impressões) de uma carta
  api/pool          coleção + totais + histórico
  api/pool/adjust   +/− quantidade (registra histórico)
components/Pool.tsx interface principal
lib/auth.ts         hash de PIN e sessão assinada
lib/catalog.ts      catálogo (somente leitura)
lib/pool-db.ts      usuários, coleção e histórico
scripts/            geração do catálogo
```
