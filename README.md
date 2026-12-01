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
- No celular a câmera exige **HTTPS** (o deploy no Railway já fornece).
- Se o leitor não reconhecer, a tela oferece busca manual com o texto lido.

Testes do matching (sem navegador):

```bash
npm test
```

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
