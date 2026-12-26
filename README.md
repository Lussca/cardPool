# CardPool

Pool (coleção) compartilhado de cartas de Pokémon TCG para duas pessoas: cada uma entra
com nome + PIN e pode adicionar/remover quantidades, com histórico de quem alterou o quê.

Projeto separado do DeckForge, mas usa o **catálogo de cartas** gerado a partir do banco
dele (busca por nome em inglês ou português, imagens, set e preço).

## Como funciona

- **Catálogo** (`data/catalog.db`): somente leitura, 21.432 cartas. Gerado pelo script
  `npm run catalog` a partir do banco do DeckForge.
- **Pool**: gravável, com usuários, coleção e histórico. Turso na web, `data/pool.db` no computador.
- **Login**: nome + PIN (scrypt). Sessão em cookie HttpOnly assinado (HMAC).
- **Edições**: cada carta pode ter várias impressões (sets). A busca mostra a mais recente
  e permite escolher a edição ao clicar na carta; cada edição é contada separadamente.
- **Leitor de cartas**: em `/scan`, a webcam (ou uma foto) identifica o nome e o número da
  carta com OCR local e leva para a tela de confirmação da edição.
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

## Leitor de cartas (webcam)

Abra **/scan** (ou o botão “📷 escanear” na tela do pool):

1. **Ligar câmera** (PC) ou **Enviar foto** (também funciona no PC, útil para testar).
2. Encaixe a carta na moldura verde e toque em **Ler carta** (ou aperte espaço).
3. O OCR roda **no navegador** (`tesseract.js`, modelos `por+eng`, ~8 MB no primeiro uso).
4. Confira o nome, escolha a edição (o número lido `196/198` pré-seleciona a impressão)
   e clique em **Adicionar ao pool**.

Detalhes:

- A imagem **não sai do navegador**; só as linhas de texto vão para `/api/identify`.
- O matching tolera acentos, ruído e erros de OCR e compara com o nome em inglês e português.
- Sem câmera? O upload de foto percorre o mesmo caminho.
- No celular a câmera exige **HTTPS** (o deploy na Vercel já fornece).
- Se o leitor não reconhecer, a tela oferece busca manual com o texto lido.

Testes do matching (sem navegador):

```bash
npm test
```

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `POOL_USERS` | `Jogador 1:1234,Jogador 2:5678` | Usuários iniciais (`Nome:PIN,Nome:PIN`). Também lê `POOL_USERS_2`, `POOL_USERS_3`… |
| `SESSION_SECRET` | valor de dev | Segredo do cookie de sessão |
| `TURSO_DATABASE_URL` | — | Banco online do pool (obrigatório na Vercel) |
| `TURSO_AUTH_TOKEN` | — | Token do Turso |
| `POOL_DB` | `data/pool.db` | Arquivo local do pool, usado sem o Turso |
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

## Deploy grátis (Vercel + Turso)

1. No [Turso](https://turso.tech), crie um banco e copie a **URL** (`libsql://…`) e um **token** de acesso.
2. Na [Vercel](https://vercel.com), importe este repositório do GitHub.
3. Em *Environment Variables*, configure:

   | Variável | Valor |
   |---|---|
   | `TURSO_DATABASE_URL` | URL do banco |
   | `TURSO_AUTH_TOKEN` | token do banco |
   | `POOL_USERS` | `Nome:PIN,Nome:PIN` (PINs de 8 números ou mais) |

4. Deploy. As tabelas e os usuários são criados no primeiro acesso.

O catálogo (`data/catalog.db`) vai junto no deploy; só o pool fica no Turso. O banco começa
vazio: a coleção do `data/pool.db` local não é enviada.

Em produção o app não funciona sem `POOL_USERS`, porque os PINs de teste são públicos. O segredo
do cookie é derivado do token do Turso; para usar outro, defina `SESSION_SECRET`.

## Segurança

- O segredo do cookie vem de `SESSION_SECRET` ou, sem ele, do `TURSO_AUTH_TOKEN`.
- O cookie é `Secure` quando `NODE_ENV=production` — use HTTPS (a Vercel já fornece).
- Não há cadastro público: só os usuários do `POOL_USERS` entram.
- Para trocar PINs, apague as linhas de `users` no banco e faça um novo deploy.

## Estrutura

```
app/
  login/            tela de entrada
  scan/             leitor de cartas (webcam/foto)
  api/login         autenticação (cookie)
  api/users         nomes disponíveis
  api/search        busca no catálogo (com qtd atual e nº de edições)
  api/printings     edições (impressões) de uma carta
  api/identify      OCR → cartas candidatas do catálogo
  api/pool          coleção + totais + histórico
  api/pool/adjust   +/− quantidade (registra histórico)
components/Pool.tsx    interface principal
components/Scanner.tsx leitor de cartas (câmera + OCR)
components/CardImage.tsx imagem com fallback webp→png
lib/auth.ts         hash de PIN e sessão assinada
lib/catalog.ts      catálogo (somente leitura)
lib/identify.ts     normalização e matching do OCR
lib/pool-db.ts      usuários, coleção e histórico
scripts/            geração do catálogo
```
