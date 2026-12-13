# SEO do gruponxdigital.com — como funciona

O site continua sendo editado/exportado do jeito de sempre (Claude Design). A diferença é que o
que vai ao ar passa por um **build automático** no GitHub Actions a cada push na `main`
(`.github/workflows/deploy.yml` → `tools/build.mjs`). Os arquivos do repositório não são alterados
pelo build; a versão publicada é gerada em `_site/`.

> **Configuração necessária (uma vez):** em *Settings → Pages → Build and deployment → Source*,
> escolher **GitHub Actions**. O domínio personalizado (gruponxdigital.com) continua o mesmo.

## O que o build faz em cada página

1. **Pré-renderização** — abre a página num Chrome sem tela, espera o React montar e grava o HTML
   pronto dentro de `<div id="dc-prerender">`. Assim:
   - Google, Bing, ChatGPT, Perplexity, Claude, Gemini e qualquer robô que **não executa JavaScript**
     leem o texto final (antes viam `{{ botHeading }}`, `{{ recursos }}` etc.);
   - o visitante vê a página na hora, sem esperar o React (melhora LCP / Core Web Vitals).
   Quando o runtime do Claude Design monta a página, o pré-render é trocado pela versão interativa na
   mesma fração de segundo (`vendor/dc-prerender.js`). O visual e as interações não mudam.
2. **`<helmet>` → `<head>`** — title, description, canonical, Open Graph e JSON-LD passam a estar no
   `<head>` do HTML entregue (antes ficavam no `<body>` até o JavaScript rodar).
3. **React local e sem travar** — `vendor/react*.js` com `defer`, em vez de carregar do unpkg.com.
4. **Imagens** — PNG/JPG pesados viram **WebP** no tamanho em que aparecem
   (ex.: `moca7-hq.png` 728 KB → 31 KB). As imagens abaixo da dobra ganham `loading="lazy"` e a principal
   ganha `fetchpriority="high"` + preload.
5. **Schema.org** — `tools/schema.json` (empresa, site e o software NX Systems com preço inicial) vai em
   todas as páginas; páginas de solução ganham `Service`; páginas internas ganham `BreadcrumbList`.
6. **noindex / títulos** — `tools/seo.config.json` controla quem fica fora do Google (`/planos`,
   `/planos-suporte`, `/obrigado`, `/mapa-do-site`, `/kanban`).
7. **Arquivos gerados** — `sitemap.xml` (com a data real de cada página), `sitemap-urls.txt` e
   `llms-full.txt` (texto de todas as páginas públicas, para IAs).
8. **IndexNow** — depois do deploy, avisa Bing/Copilot/ChatGPT (via Bing), Yandex, Seznam e Naver.
9. **Fonte Inter no próprio site** — troca o Google Fonts por `/fonts/inter-*.woff2` (pacote
   `@fontsource-variable/inter`), com preload e uma fonte de reserva com as mesmas medidas. Isso acabou
   com o "pulo" do texto quando a fonte carregava (CLS do PageSpeed no celular: 0,465).

## Arquivos que ficam no repositório (não apagar ao reexportar)

| Arquivo | Para que serve |
|---|---|
| `tools/build.mjs`, `tools/seo.config.json`, `tools/schema.json` | build de SEO |
| `.github/workflows/deploy.yml`, `package.json`, `package-lock.json` | deploy automático |
| `vendor/` | React local + troca do pré-render |
| `robots.txt` | libera buscadores e robôs de IA, aponta o sitemap |
| `llms.txt` | resumo da NX para assistentes de IA (editar à mão quando mudar algo importante) |
| `f05e9a791925c4914ffdc7d21521ee38.txt` | chave do IndexNow |
| `googlea99af147e00e01c9.html`, `BingSiteAuth.xml` | verificações do Google e do Bing |
| `404.html` | página de erro própria |
| `tubarao-sc.html` | página local "NX Digital em Tubarão/SC" (busca local + região sul de SC) |
| `chatbot-whatsapp-tubarao-sc.html`, `api-oficial-whatsapp-tubarao-sc.html`, `agente-de-ia-tubarao-sc.html` | páginas locais por solução, ligadas a partir de `/tubarao-sc` |

**Ao reexportar o layout novo, manter também no rodapé:** o link do endereço para o Google Maps,
"Avalie a NX no Google" e "NX Digital em Tubarão/SC" (`/tubarao-sc`). E, nos formulários, o
`aria-label` do campo "Quantidade de usuários" e o sublinhado do link da Política de Privacidade
(acessibilidade do PageSpeed).

## Quando mudar algo

- **Endereço, telefone, horário, preço** (ex.: a mudança de sede): atualizar `tools/schema.json`,
  `llms.txt`, o rodapé das páginas e o Perfil da Empresa no Google — tudo igual, letra por letra.
- **Página nova**: basta exportar; se tiver `<link rel="canonical">` e não tiver noindex, entra sozinha
  no sitemap. Se for de solução, adicionar em `services` no `tools/seo.config.json`.
- **Página que não deve aparecer no Google**: adicionar em `noindex` no `tools/seo.config.json`.
- **Rodar o build localmente**: `npm ci && npx playwright install chromium && npm run build`
  (resultado em `_site/`).

## Títulos e descrições que sobrevivem a uma reexportação

As descrições das páginas (o texto que aparece no Google e quando o link é compartilhado) ficam em
`tools/seo.config.json`, em `overrides`. O build aplica esses textos por cima do que vier do layout,
então eles continuam valendo mesmo se o site for reexportado do Claude Design. Para mudar uma
descrição, edite ali (ideal: 140 a 160 caracteres).
