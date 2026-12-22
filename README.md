# 🦁 Iron Jungle — Painel de Rádio

Sistema de **rádio interna para academia**: um painel de controle para a recepção/dono que controla o Spotify do computador da academia, toca **spots, vinhetas e avisos por voz** entre as músicas, e um **app de votação** onde os alunos pedem músicas pelo celular.

Tudo é front-end estático (HTML + JavaScript puro, sem build), hospedado no **GitHub Pages**, com **Supabase** como backend (banco, autenticação e tempo real).

---

## Sumário

- [Visão geral](#visão-geral)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Funcionalidades](#funcionalidades)
  - [Painel (index.html)](#painel-indexhtml)
  - [App dos alunos (votar.html)](#app-dos-alunos-votarhtml)
- [Arquitetura](#arquitetura)
- [Tecnologias e serviços externos](#tecnologias-e-serviços-externos)
- [Banco de dados (Supabase)](#banco-de-dados-supabase)
- [Como funciona a reprodução dos spots](#como-funciona-a-reprodução-dos-spots)
- [Como funciona a fila de pedidos](#como-funciona-a-fila-de-pedidos)
- [Instalação e uso](#instalação-e-uso)
- [Biblioteca de áudios](#biblioteca-de-áudios)
- [Armazenamento local e backup](#armazenamento-local-e-backup)
- [Versionamento](#versionamento)
- [Testes](#testes)
- [⚠️ Segurança — leia antes de publicar](#️-segurança--leia-antes-de-publicar)
- [Solução de problemas](#solução-de-problemas)
- [Roadmap sugerido](#roadmap-sugerido)

---

## Visão geral

| Peça | Para quem | O que faz |
|------|-----------|-----------|
| **Painel** (`index.html`) | Dono / recepção | Conecta ao Spotify Premium, controla a reprodução, programa e dispara spots, faz chamadas por voz, modera pedidos dos alunos. |
| **App de votação** (`votar.html`) | Alunos | Login com Google, busca de músicas no Spotify, pedido de música, reações (👍/👎), ranking e histórico. |
| **Spotify** | Computador da academia | Precisa estar aberto, com Premium, tocando — é ele quem de fato emite o som. |

O painel precisa ficar **aberto em um navegador no computador da academia**: é ele quem monitora o que está tocando, injeta os spots, envia os pedidos dos alunos para a fila do Spotify e aplica as regras de moderação.

---

## Estrutura do repositório

```
painel-radio/
├── index.html          # Painel de controle (SPA em arquivo único)
├── votar.html          # App de votação dos alunos (SPA em arquivo único)
├── callback.html       # Utilitário: exibe o "code" do OAuth do Spotify
├── test-fila.html      # Teste isolado do endpoint de fila do Spotify
└── *.mp3               # Biblioteca de áudios (spots, trilhas e vinhetas)
```

> O repositório não tem `package.json`, bundler ou testes automatizados. Cada HTML é autossuficiente e carrega suas dependências via CDN.

---

## Funcionalidades

### Painel (`index.html`)

Acesso protegido por um **portão de usuário/senha** na recepção e, em seguida, login com **Spotify (OAuth 2.0 + PKCE)**.

| Menu | Descrição |
|------|-----------|
| 📊 **Dashboard** | Visão geral: spots ativos, contadores e atividade. |
| 🎙️ **Meus Spots** | Lista, edita, ativa/desativa, exclui e **agenda** os spots (grade por dia da semana e horário). Mostra histórico de execuções. |
| ➕ **Criar Spot** | Cria um spot com trilha instrumental (Rock/Metal, Pop, Hip-Hop, Datas Comemorativas ou upload próprio), áudio do locutor, duração da intro (0–5 s) e opção **"Tocar junto com a música"**. Inclui **preview da mixagem** com medidores. |
| 📣 **Chamada à Recepção** | Chama aluno ou professor pelo nome, por voz (Google TTS), pausando o Spotify. |
| 🚗 **Chamada de Veículo** | Chama o proprietário de um veículo por placa (modelo e cor opcionais). |
| 📅 **Agenda da Semana** | Visão semanal dos spots agendados. |
| 📢 **Avisos por Voz** | Digita um texto, gera a voz (Google TTS), toca um sinal de rádio e o aviso. Mantém histórico dos últimos 20 avisos e permite repetir. |
| 🚫 **Restrições** | Moderação dos pedidos: gêneros permitidos/bloqueados, artistas e músicas bloqueados, bloqueio de rap BR, limite de 👎 para pular música, **restrição ao Wi-Fi da academia** (por IP), banimento/desbanimento de alunos. |
| ⚙️ **Configurações** | Intervalo entre spots (a cada 1–10 músicas), volume dos spots (10–100%), **exportar/importar backup**. |

Na **barra inferior "Tocando agora"**: capa, título, artista, progresso, contador `músicas/intervalo` até o próximo spot, ⏮ ⏯ ⏭ e 🚫 (bloquear a música atual e pular).

**Automações do painel:**

- **Spots automáticos** a cada *N* músicas, sorteados em "baralho" embaralhado (sem repetir até todos tocarem).
- **Spots agendados** por dia/horário (verificação a cada 30 s).
- **Pré-carregamento** do próximo spot para evitar silêncio com internet lenta.
- **Retomada automática** do Spotify após spots/avisos e após queda de conexão.
- **Pulo por reações negativas**: se uma música receber N 👎 nos últimos 10 min, é pulada.
- **Envio dos pedidos dos alunos** para a fila real do Spotify (ver [fila de pedidos](#como-funciona-a-fila-de-pedidos)).
- **Presença**: mostra alunos online via Supabase Realtime.

### App dos alunos (`votar.html`)

1. **Login com Google** (Supabase Auth).
2. Verifica **banimento** e, se configurado, se o aluno está no **Wi-Fi da academia** (compara o IP público com o IP cadastrado).
3. **Busca de músicas** no catálogo do Spotify; o gênero do artista é obtido via **Last.fm** (com cache no Supabase) e filtrado pelas regras de gêneros/artistas/músicas do painel.
4. **Fila justa**: cada aluno tem **1 pedido ativo** — só pede de novo quando a música dele tocar (com válvula de segurança de 10 min caso o painel esteja fechado).
5. **Votos agrupados** por música + artista, ignorando álbum/versão.
6. **Reações** (👍/👎) à música tocando, **ver quem votou**, **ranking** (alunos e músicas), **histórico** de pedidos e **fila atual** do Spotify.

### Páginas auxiliares

- **`callback.html`** — página de redirecionamento que apenas mostra o `code` retornado pelo Spotify no OAuth (útil para obter tokens manualmente).
- **`test-fila.html`** — teste isolado: busca uma faixa e tenta adicioná-la à fila (`POST /me/player/queue`) usando o token salvo pelo painel (`ij_token`). Retorna `204` (sucesso), `401` (token expirado), `403` (bloqueado) ou `404` (nenhum dispositivo ativo).

---

## Arquitetura

```
┌──────────────────────┐        ┌─────────────────────────┐
│  Alunos (celular)    │        │  PC da academia         │
│  votar.html          │        │  index.html (painel)    │
│  Login Google        │        │  + Spotify Premium      │
└─────────┬────────────┘        └───────┬─────────┬───────┘
          │                             │         │
          │    pedidos / reações /      │         │ Web API (OAuth PKCE)
          │    presença / config        │         ▼
          ▼                             ▼   ┌───────────┐
        ┌──────────────────────────────┐    │  Spotify  │
        │          Supabase            │    └───────────┘
        │ Postgres · Auth · Realtime   │    ┌───────────────────┐
        └──────────────────────────────┘    │ Google Cloud TTS  │
                                            │ ElevenLabs (vozes)│
   Last.fm (gêneros) ◄── votar.html         └───────────────────┘
```

- **Painel → Supabase**: lê pedidos pendentes, marca como `enviado`/`tocado`/`falhou`, publica a fila atual e o token de catálogo em `config`.
- **Alunos → Supabase**: gravam pedidos, reações e heartbeat de presença; leem a configuração e a fila publicada.
- **Painel → Spotify**: lê o player, pausa/retoma, pula, enfileira músicas.
- **Painel → TTS**: gera áudio de chamadas e avisos.

---

## Tecnologias e serviços externos

| Serviço | Uso |
|---------|-----|
| **HTML/CSS/JS puro** | Interface e lógica (sem framework nem build). Fontes *Bebas Neue* e *Rajdhani* (Google Fonts). |
| **GitHub Pages** | Hospedagem estática. Também serve os MP3 (spots e trilhas). |
| **Supabase** (`@supabase/supabase-js@2` via jsDelivr) | Banco Postgres, Auth (Google) e Realtime (presença). |
| **Spotify Web API** | Controle de reprodução, busca e fila. OAuth 2.0 com **PKCE** no painel; *Client Credentials* para o catálogo público. |
| **Google Cloud Text-to-Speech** | Vozes `pt-BR-Wavenet-*` das chamadas e avisos. |
| **ElevenLabs** | Listagem/geração de vozes (opcional). |
| **Last.fm** | Descobrir os gêneros (tags) dos artistas. |
| **Web Audio API** | Mixagem (fade de trilha + locutor) e preview. |
| **IndexedDB** (`IronJungleDB`) | Armazena áudios dos spots no navegador. |

**Escopos do Spotify usados:** `user-read-playback-state`, `user-modify-playback-state`, `user-read-currently-playing`, `playlist-read-private`, `playlist-read-collaborative`, `playlist-modify-public`, `playlist-modify-private`.

---

## Banco de dados (Supabase)

Tabelas utilizadas pelo código (o schema SQL **não está versionado** neste repositório — veja o [Roadmap](#roadmap-sugerido)):

| Tabela | Uso |
|--------|-----|
| `pedidos` | Pedidos de música dos alunos: `aluno_google_id`, `spotify_track_id`, `musica_nome`, `artista_nome`, `status` (pendente/`enviado`/`falhou`), `criado_em`, `enviado_em`, `tocado_em`. |
| `reacoes` | Reações por faixa: `spotify_track_id`, `tipo` (`like`/`dislike`), `criado_em`. |
| `banidos` | Alunos banidos de pedir músicas. |
| `atividade` | Heartbeat de presença dos alunos. |
| `genero_cache` | Cache de gêneros por artista (evita estourar o limite do Last.fm). |
| `config` | Pares `chave` / `valor` com a configuração compartilhada entre painel e app. |

**Chaves usadas em `config`:**

| Chave | Significado |
|-------|-------------|
| `catalog_token`, `catalog_token_expira` | Token de catálogo do Spotify publicado pelo painel para as buscas dos alunos. |
| `generos_permitidos` / `generos_bloqueados` | Listas (separadas por vírgula) de gêneros liberados/bloqueados. |
| `artistas_bloqueados` / `musicas_bloqueadas` | Listas de artistas e músicas vetados. |
| `bloquear_rap_br` | `1` para bloquear rap brasileiro. |
| `limite_dislikes` | Nº de 👎 (últimos 10 min) que faz o painel pular a música. `0` desativa. |
| `ip_academia` | IP público da academia; se preenchido, só quem estiver nele pode pedir músicas. |

> **Row Level Security (RLS):** como a chave `anon` é pública no front-end, a segurança dos dados depende **inteiramente** das políticas RLS. Revise-as com atenção.

---

## Como funciona a reprodução dos spots

1. O painel faz **polling do Spotify a cada 3 s** e detecta troca de faixa.
2. A cada *N* músicas (configurável), `triggerAutoSpot()` pega o próximo spot do baralho embaralhado. Spots **com agendamento** ficam fora do sorteio e só tocam no horário marcado.
3. `playSpotById()`:
   - **Modo padrão:** pausa o Spotify → toca a intro instrumental (0–5 s), faz *fade* para o locutor, depois *fade* de volta e encerra → **retoma** o Spotify com verificação.
   - **Modo "Tocar junto":** o Spotify continua tocando e a vinheta é sobreposta (ideal para vinhetas curtas).
4. O áudio do locutor (`.mp3`) é referenciado **pelo nome do arquivo** publicado neste repositório no GitHub Pages; as trilhas instrumentais são sorteadas entre as amostras `rock-*`, `pop-*`, `rap-*`, `comemorativa-*` ou vêm de upload personalizado.
5. Cada execução é registrada no **histórico de spots** (manual, aleatório ou agendado).

---

## Como funciona a fila de pedidos

1. Alunos gravam pedidos em `pedidos` (votos da mesma música/artista são agrupados) e eles aparecem em **"Concorrendo para tocar"**.
2. O painel checa a cada **2 s**. Quando faltam **30 s** (`JANELA_ENVIO_MS`) para a música atual acabar, escolhe a **mais votada** (empate: a pedida primeiro). Se **nenhum voto existia** quando os 30 s finais começaram, o painel espera até faltarem **15 s** (`ENVIO_TARDIO_MS`) para juntar os votos que chegarem nesse meio-tempo, e então envia a mais votada.
3. Como a fila do Spotify **não permite reordenar**, só **uma** música de aluno é enviada por faixa. Votos que chegam depois disso disputam a vez seguinte.
4. Se a votada já está tocando ou é a **próxima** da fila, o voto só é contabilizado. Se ela aparece **mais à frente na playlist**, é enfileirada mesmo assim, para tocar logo; quando a playlist chegar na cópia dela, o painel **pula a repetição** automaticamente.
5. Pedidos de uma música já enviada que **ainda não tocou** só somam voto; se ela **já tocou**, um pedido novo entra na disputa normalmente.
6. Envia via `POST /me/player/queue`, marca o pedido como `enviado` e, quando a faixa toca, preenche `tocado_em` (liberando o aluno para pedir de novo).
7. Falhas são marcadas como `falhou`; o status é exibido no painel, abaixo da música atual.
8. O painel publica a **fila atual** em `config` para os alunos verem em `votar.html`.

**Pulos (⏭, 🚫, 👎 e repetição da playlist):** antes de pular, o painel envia a mais votada à fila, para que ela — e não a próxima da playlist — entre depois do pulo.

**Resgate:** se uma música **não votada** começar a tocar enquanto havia votada esperando (envio que chegou tarde, rede que falhou na janela, voto nos últimos segundos), o painel a pula nos primeiros **12 s** (`INICIO_FAIXA_MS`) e a votada entra no lugar. Não há resgate:
- para votos feitos **depois** que a música atual começou (esses esperam a janela normal);
- por 30 s depois de usar o ⏮ (voltar) no painel;
- enquanto um spot está tocando.

> Atenção: com votos esperando, uma música escolhida **direto no app do Spotify** do computador também é pulada pelo resgate. Para tocar algo manualmente, faça isso quando não houver pedidos concorrendo.
>
> Para ajustar a antecedência do envio, mude `JANELA_ENVIO_MS` em `index.html` (valores menores que ~15 s voltam a arriscar que o Spotify já tenha escolhido a próxima faixa, principalmente com **Crossfade** ligado).

---

## Instalação e uso

### Pré-requisitos

- Conta **Spotify Premium** da academia, com o app aberto no computador.
- Projeto no **Supabase** (com tabelas, RLS e provedor Google habilitado).
- App cadastrado no **Spotify for Developers** (Client ID + Redirect URI).
- Chaves do **Google Cloud TTS**, **Last.fm** e (opcional) **ElevenLabs**.
- Repositório com **GitHub Pages** ativo.

### Configuração

Hoje as configurações ficam como constantes no topo dos scripts:

| Arquivo | Constantes |
|---------|------------|
| `index.html` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `CLIENT_ID`, `REDIRECT_URI`, `SCOPES`, `ELEVEN_API_KEY`, `GOOGLE_TTS_KEY`, `COLLAB_PLAYLIST_ID`, `GATE_USER`, `GATE_PASS` |
| `votar.html` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `LASTFM_API_KEY` |

No **Spotify Dashboard**, cadastre o `REDIRECT_URI` exatamente igual ao valor do código (ex.: `https://<usuario>.github.io/painel-radio`). No **Supabase → Auth → URL Configuration**, adicione a URL do `votar.html`.

### Publicar

1. Faça *fork*/clone e ajuste as constantes acima.
2. Ative o **GitHub Pages** (branch `main`, raiz).
3. Acesse `https://<usuario>.github.io/painel-radio/` (painel) e `.../votar.html` (alunos).

### Rodar localmente

Não há build. Sirva a pasta com qualquer servidor estático:

```bash
npx serve .
# ou
python -m http.server 8080
```

> O login do Spotify exige que o `redirect_uri` esteja cadastrado; para testar localmente, cadastre também `http://localhost:8080` (ou use a URL do GitHub Pages).

### Uso diário

1. No PC da academia, abra o painel, entre com o usuário/senha da recepção e **conecte com o Spotify**.
2. Abra o Spotify e dê **play** em uma playlist.
3. Deixe a aba do painel **aberta** (ela é o "maestro" do sistema).
4. Compartilhe o link/QR de `votar.html` com os alunos.

### Criando um spot novo

1. Grave/gere o áudio do locutor (ex.: no ElevenLabs) e **suba o `.mp3` neste repositório**.
2. No painel: **Criar Spot** → informe o nome, a trilha, o nome do arquivo (ex.: `spot-foco-treino.mp3`) e a duração da intro.
3. Use ▶ para testar e **Preview** para ouvir a mixagem; salve.
4. Opcional: defina uma **grade de horários** na lista de spots.

---

## Biblioteca de áudios

| Arquivos | Tipo |
|----------|------|
| `rock-1…4.mp3`, `pop-1…4.mp3`, `rap-1…4.mp3`, `comemorativa-1…4.mp3` | **Trilhas instrumentais** sorteadas por gênero. |
| `vinheta.ironjungle.mp3` | Vinheta da marca. |
| `academia.*.mp3`, `geral.seguranca.mp3`, `organizacao.mp3`, `celular.mp3`, `foco.treino.mp3` | Spots institucionais (regras, uso de aparelhos, 15 minutos, segurança, organização, celular, foco no treino). |
| `Encerramento 15h.mp3`, `Encerramento 22h.mp3`, `5 minutos encerramento.mp3` | Avisos de encerramento do expediente. |
| `compartilhe.mp3`, `escolher.trilha.sonora.mp3`, `pergunte.mp3` | Spots de divulgação/engajamento. |
| `DiaDosPais.mp3`, `natal.anonovo.mp3`, `proximo.feriado.mp3`, `academia.funcionamento.feriado.mp3`, `DjAcademia.mp3`, `reajuste.mensalidade.mp3`, `202608080121.mp3` | Datas comemorativas e comunicados pontuais. |

> Os arquivos somam dezenas de MB. Se o repositório crescer muito, considere **Git LFS** ou um bucket de armazenamento.

---

## Armazenamento local e backup

O painel guarda estado no **navegador** do computador da academia:

| Local | Chave / nome | Conteúdo |
|-------|--------------|----------|
| `localStorage` | `ij_spots`, `ij_settings`, `ij_songCount`, `ij_lastTrackId`, `ij_spot_baralho`, `ij_avisos_hist` | Spots, configurações, contadores, baralho e histórico de avisos. |
| `localStorage` | `ij_token`, `ij_refresh`, `ij_verifier` | Tokens do Spotify e verificador PKCE. |
| `localStorage` | `ij_gate_ok` | Marca que o portão de senha foi liberado. |
| `IndexedDB` | `IronJungleDB` → `audios` | Áudios dos spots (TTS e instrumental). |

**Backup:** *Configurações → Exportar Backup* gera `iron-jungle-backup-<data>.json` (spots, configurações e avisos). *Importar Backup* restaura em outro computador. Os áudios de upload podem precisar ser reenviados após restaurar.

> ⚠️ Limpar os dados do navegador apaga spots e configurações. **Exporte backups periodicamente.**

---

## Versionamento

A versão em uso aparece:

- **Painel:** no rodapé da barra lateral, nas telas de senha e de login do Spotify, e no título da aba (`… · v2.2`).
- **App dos alunos:** na tela de login e no fim da página.

**Aviso de atualização:** as duas páginas conferem o arquivo publicado a cada 5 minutos (e sempre que a aba volta a ficar visível). Se ele mudou, aparece no topo a faixa **"🔄 Nova versão disponível — Recarregar"**. O painel fica aberto o dia todo, então sem recarregar ele continua rodando a versão antiga.

> Depois de recarregar o painel, clique uma vez na página para liberar o áudio dos spots (regra de autoplay dos navegadores).
>
> O GitHub Pages pode levar alguns minutos (até ~10) para publicar uma mudança; o aviso aparece depois disso.

### Como lançar uma nova versão

1. Faça as mudanças.
2. Aumente `APP_VERSAO` e `APP_VERSAO_DATA` no fim do **`index.html` e do `votar.html`** (os dois com o mesmo número).
   - Correção ou ajuste: `2.2` → `2.3`.
   - Mudança grande: `2.x` → `3.0`.
3. Registre a versão na tabela abaixo.
4. Publique (commit/push ou upload no GitHub).

Mesmo se o passo 2 for esquecido, o aviso de atualização ainda aparece (ele compara o arquivo inteiro), mas o número exibido não muda e fica impossível saber qual versão está rodando.

Antes de publicar uma mudança na lógica da fila, rode os [testes](#testes).

### Histórico de versões

| Versão | Data | Mudanças |
|--------|------|----------|
| 2.4 | 15/12/2026 | Novo botão "Bloquear Pop Brasileiro" em Restrições de Conteúdo (chave `bloquear_pop_br` na tabela `config`): bloqueia artistas com tag de MPB / pop brasileiro, ou de pop (sem rock) junto com tag de Brasil. |
| 2.5 | 16/12/2026 | 👍/👎 agora só aparecem em música pedida por aluno. Músicas que já eram da playlist (mesmo que alguém tenha clicado em "+ Pedir") não têm mais like/dislike. O painel marca essas músicas e publica a lista na fila pública (`nativas`). |
| 2.6 | 16/12/2026 | Aviso para o aluno quando a música tocando é da playlist: "👍/👎 só valem para músicas pedidas pelos alunos". |
| 2.7 | 18/12/2026 | Novo botão "Bloquear Artistas Sem Gênero" em Restrições de Conteúdo (chave `bloquear_sem_genero` na tabela `config`, desligado por padrão): bloqueia artistas sem nenhuma tag útil no Last.fm. |
| 2.8 | 18/12/2026 | Correção: artista com gênero vazio no cache (ex.: Charlie Brown Jr) agora é consultado de novo no Last.fm; erros do Last.fm não são mais gravados como "sem gênero" e não bloqueiam; busca com autocorreção do nome. |
| 2.9 | 19/12/2026 | Correção no bloqueio de Pop Brasileiro: banda cuja tag principal é rock/metal/punk/hardcore não é mais bloqueada só por ter "pop" como tag secundária (ex.: Charlie Brown Jr). |
| 3.0 | 19/12/2026 | Correção: artista que o Last.fm não conhece (erro "artista não encontrado") agora conta como sem gênero e é barrado pelo bloqueio de artistas sem gênero. Só erros reais (limite de uso, instabilidade) continuam liberando. |
| 3.1 | 19/12/2026 | Filtro de gênero agora confere todos os artistas da música (principal e participações): se algum for barrado, a música não aparece na busca. |
| 3.2 | 22/12/2026 | Ajustes no filtro de gênero: house/techno/trance/edm contam como eletrônico quando "electronic" ou "dance" está permitido; "brazil" passa a ser tag de ruído; Gêneros Bloqueados valem só para as 3 primeiras tags úteis (evita barrar rap por "g-funk" em tag secundária). |
| 3.3 | 22/12/2026 | A busca no Spotify agora traz 40 resultados (4 páginas em paralelo) em vez de 20, para músicas de artistas com muitas faixas não ficarem de fora antes do filtro de gênero. |
| 2.3 | 01/12/2026 | Junta a 2.2 com a mudança publicada pelo site do GitHub no mesmo dia: a votada que está mais à frente na playlist é "puxada para frente" com a mesma faixa da playlist, a lista de repetições a pular fica salva no navegador (vale mesmo depois de recarregar o painel), detecção de música reiniciada e leitura da música atual pelo relógio do Worker (não desacelera com a aba em segundo plano). |
| 2.2 | 01/12/2026 | Correção do atraso das músicas votadas: envio aos 30 s finais (15 s se o primeiro voto chega dentro da janela), música votada que estava mais à frente na playlist passa a ser enfileirada, envio antes de pulos (⏭/🚫/👎), resgate nos primeiros 12 s, pedido de música que já tocou volta a concorrer. Versão visível e aviso de atualização nas duas páginas. |
| 2.1 | — | Versão anterior (sem registro de mudanças). |

---

## Testes

A pasta [`testes/`](testes/) tem um simulador da fila de pedidos. Ele roda o JavaScript **real** do `index.html` com um **Spotify e um Supabase falsos** (playlist simulada, votos em memória, relógio acelerado). **Não acessa a internet nem mexe em produção** — nada é enviado ao Spotify nem ao banco de verdade.

Precisa do [Node.js](https://nodejs.org/) 18 ou mais novo. Na raiz do repositório:

```bash
node testes/cenarios.js
```

O comando mostra, para cada cenário, a sequência de músicas que tocou e quando cada pedido foi enviado, e termina com um resumo (`12/12 cenários passaram`). Sai com erro (código 1) se algum falhar.

Para comparar com uma versão antiga do git:

```bash
git show <commit>:index.html > /tmp/index-antigo.html
node testes/cenarios.js /tmp/index-antigo.html index.html
```

| Cenário | O que confere |
|---------|---------------|
| 1 | Voto antes dos 30 s finais toca logo em seguida. |
| 2 | Várias votadas tocam em ordem de votos, sem playlist no meio. |
| 3 | Empate: vale a pedida primeiro. |
| 4 | Votada que está mais à frente na playlist é enfileirada, e a repetição é pulada. |
| 5 | 1º voto dentro dos 30 s finais espera até 15 s para juntar votos. |
| 6 | Voto com 5 s restantes e crossfade: o resgate pula a música da playlist. |
| 7 | Voto no último segundo (limitação conhecida: pode tocar uma música da playlist antes). |
| 8 | ⏭ com voto esperando: entra a votada. |
| 9 | Spotify sem resposta nos 30 s finais: o resgate corrige na música seguinte. |
| 10 | Voto feito depois que a música da playlist começou não a corta. |
| 11 | Pedir de novo uma música que já tocou funciona. |
| 12 | ⏮ com voto esperando não corta a música voltada. |

**Limites da simulação:** não há atraso de rede (na academia o resgate leva ~2–5 s, não ~0 s), e o comportamento do Spotify (fila, pré-carregamento, crossfade) é imitado de forma simplificada. Spots e o aviso de nova versão não são testados. A confirmação final continua sendo um teste rápido no painel da academia.

Para criar um cenário novo, copie um dos existentes em `testes/cenarios.js`: os eventos (`voto`, botões, falhas) disparam quando a condição sobre o Spotify simulado é atingida (`tocando('p1', 60)` = Playlist 01 aos 60 s; `faltando('p1', 5)` = 5 s para acabar), e `ok` confere a sequência de músicas que tocou.

---

## ⚠️ Segurança — leia antes de publicar

A revisão do código identificou **segredos embutidos no front-end**. Como o repositório é servido publicamente pelo GitHub Pages, **qualquer pessoa pode lê-los** e usá-los às suas custas:

| Item | Onde | Risco | Ação recomendada |
|------|------|-------|------------------|
| **Chave da ElevenLabs** (`ELEVEN_API_KEY`) | `index.html` | Consumo de créditos por terceiros. | **Revogar e gerar nova**; mover para um backend/proxy. |
| **Chave do Google Cloud TTS** (`GOOGLE_TTS_KEY`) | `index.html` | Uso indevido gera cobrança. | **Revogar**, criar nova com *restrição por HTTP referrer* e por API. |
| **Spotify Client Secret** | `index.html` (fluxo *Client Credentials*) | Permite se passar pelo app. | **Regenerar o secret** e executar esse fluxo em um backend (ex.: Supabase Edge Function). Nunca no navegador. |
| **Senha do portão** (`GATE_USER`/`GATE_PASS`) | `index.html` | A verificação é só no cliente — qualquer um lê no código-fonte e contorna. | Trocar por autenticação real (ex.: Supabase Auth com e-mail/senha e RLS por papel de administrador). |
| **Chave do Last.fm** | `votar.html` | Baixo risco (apenas leitura). | Idealmente via proxy. |
| **Chave `anon` do Supabase** | ambos | É pública por design, **mas** só é segura com **RLS bem configurado**. | Auditar as políticas das tabelas, principalmente `config`, `pedidos` e `banidos` (um aluno não deveria conseguir editar `config` ou desbanir a si mesmo). |

Além disso:

- Os segredos **permanecem no histórico do Git** mesmo se você apagá-los do arquivo. **Revogue/rotacione** em vez de só remover.
- A restrição por **Wi-Fi da academia** compara o IP público informado pelo cliente e pode ser contornada — trate-a como conveniência, não como controle de segurança.
- Os tokens do Spotify ficam em `localStorage`, expostos a qualquer XSS na página. Evite renderizar HTML vindo de usuários sem escapar (nomes de músicas, nomes de alunos, etc.).

**Caminho ideal:** mover as chamadas que usam segredos (TTS, ElevenLabs, token de catálogo do Spotify) para **Supabase Edge Functions** (ou outro backend), lendo as chaves de variáveis de ambiente, e deixar no front-end apenas o que é realmente público.

---

## Solução de problemas

| Sintoma | Causa provável | O que fazer |
|---------|----------------|-------------|
| Painel mostra "Nenhuma música tocando" | Spotify fechado ou sem dispositivo ativo. | Abra o Spotify no PC, dê play em algo e aguarde o polling. |
| Erro **404** ao enfileirar | Nenhum dispositivo ativo. | Dê play no Spotify do computador da academia. |
| Erro **401** | Token expirado. | O painel tenta renovar sozinho; se persistir, **Sair** e conectar de novo. |
| Erro **403** ao enfileirar/alterar playlist | Restrição da API do Spotify para o app/conta. | Use `test-fila.html` para diagnosticar; verifique o modo de desenvolvimento do app e os usuários autorizados no Spotify Dashboard. |
| Spot não toca / fica em silêncio | Arquivo `.mp3` não publicado ou nome errado. | Confirme o nome do arquivo e teste com ▶ no modal do spot. |
| Spotify não retoma após spot | Aba em segundo plano ou conexão instável. | O painel tenta retomar automaticamente; mantenha a aba ativa. |
| Áudio não toca ao abrir o painel | Navegadores exigem interação do usuário. | Clique em qualquer lugar da página uma vez. |
| Aluno "travado" sem poder pedir | O pedido anterior nunca foi marcado como tocado (painel fechado). | Libera sozinho após 10 min. |
| Aluno bloqueado por "Fora da Academia" | IP público diferente do cadastrado em `ip_academia`. | Conferir o IP atual da academia (pode mudar) em **Restrições**. |
| Spots sumiram | Dados do navegador foram limpos. | Importe o último backup `.json`. |

---

## Roadmap sugerido

- [ ] Remover segredos do front-end (Edge Functions) e rotacionar as chaves atuais.
- [ ] Autenticação real para o painel (substituir o portão de senha).
- [ ] Versionar o **schema SQL** e as **políticas RLS** do Supabase (`/supabase/migrations`).
- [ ] Separar CSS/JS dos HTML em arquivos próprios para facilitar manutenção.
- [ ] Mover os MP3 para uma pasta (`/audio`) ou storage dedicado.
- [ ] Adicionar `.gitignore`, licença e testes.
- [ ] Persistir spots/agendamentos no Supabase (hoje ficam só no navegador).

---

## Licença

Projeto de uso interno da **Iron Jungle Academia**. Defina uma licença antes de abrir o código ao público.
