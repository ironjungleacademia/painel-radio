// Testes da fila de pedidos dos alunos, com Spotify e Supabase simulados.
//
// Uso (na raiz do repositório, precisa do Node 18+):
//   node testes/cenarios.js                       testa o index.html atual
//   node testes/cenarios.js outro.html            testa outro arquivo
//   node testes/cenarios.js antigo.html index.html  compara versões lado a lado
//
// Para comparar com uma versão antiga do git:
//   git show <commit>:index.html > /tmp/index-antigo.html
//   node testes/cenarios.js /tmp/index-antigo.html index.html
//
// Sai com código 1 se algum cenário falhar na ÚLTIMA versão informada.
const fs = require('fs');
const path = require('path');
const { simular, V, PLAYLIST, tocando, faltando, voto } = require('./sim');
const P = PLAYLIST;

const nomes = env => env.sp.log.map(l => l.nome);
const seq = env => env.sp.log.map(l => l.nome + (l.fim && l.fim !== 'fim' ? ` [${l.fim} aos ${l.tocouS}s]` : '')).join(' → ');
const comeca = (env, esperado) => esperado.every((n, i) => nomes(env)[i] === n);

// Cada cenário: eventos (votos, botões, falhas) disparados quando a condição sobre o
// Spotify simulado fica verdadeira, e a sequência de músicas que deve tocar.
// lockMs = quanto antes do fim a Spotify já escolheu a próxima faixa (padrão 3s).
const CENARIOS = [
  {
    nome: '1. Voto antes dos 30s finais',
    duracaoMs: 360e3,
    eventos: [voto(tocando('p1', 60), V.A, 'a1')],
    ok: env => comeca(env, ['Playlist 01', 'Votada A']) && env.sp.log[0].fim === 'fim',
    esperado: 'Playlist 01 → Votada A',
  },
  {
    nome: '2. Duas votadas (A com 2 votos, B com 1)',
    duracaoMs: 500e3,
    eventos: [voto(tocando('p1', 40), V.B, 'a1'), voto(tocando('p1', 50), V.A, 'a2'), voto(tocando('p1', 60), V.A, 'a3')],
    ok: env => comeca(env, ['Playlist 01', 'Votada A', 'Votada B', 'Playlist 02']),
    esperado: 'Playlist 01 → Votada A → Votada B → Playlist 02 (sem playlist no meio)',
  },
  {
    nome: '3. Empate: vale a pedida primeiro',
    duracaoMs: 500e3,
    eventos: [voto(tocando('p1', 40), V.B, 'a1'), voto(tocando('p1', 50), V.A, 'a2')],
    ok: env => comeca(env, ['Playlist 01', 'Votada B', 'Votada A']),
    esperado: 'Playlist 01 → Votada B → Votada A',
  },
  {
    nome: '4. Votada está 3 posições à frente na playlist',
    duracaoMs: 930e3,
    eventos: [voto(tocando('p1', 60), P[3], 'a1')],
    ok: env => comeca(env, ['Playlist 01', 'Playlist 04', 'Playlist 02', 'Playlist 03', 'Playlist 04', 'Playlist 05'])
      && env.sp.log[4].fim === 'pulada' && env.sp.log[4].tocouS <= 5,
    esperado: 'Playlist 01 → Playlist 04 (votada) → 02 → 03 → 04 repetida pulada → 05',
  },
  {
    nome: '5. 1º voto dentro dos 30s finais: junta votos até 15s',
    duracaoMs: 500e3,
    eventos: [voto(faltando('p1', 25), V.X, 'a1'), voto(faltando('p1', 22), V.Y, 'a2'), voto(faltando('p1', 20), V.Y, 'a3')],
    ok: env => comeca(env, ['Playlist 01', 'Votada Y', 'Votada X']),
    esperado: 'Playlist 01 → Votada Y (2 votos) → Votada X',
  },
  {
    nome: '6. Voto com 5s restantes e crossfade de 8s',
    lockMs: 8000,
    duracaoMs: 400e3,
    eventos: [voto(faltando('p1', 5), V.A, 'a1')],
    ok: env => comeca(env, ['Playlist 01', 'Votada A'])
      || (comeca(env, ['Playlist 01', 'Playlist 02', 'Votada A']) && env.sp.log[1].fim === 'pulada' && env.sp.log[1].tocouS <= 12),
    esperado: 'Votada A logo após Playlist 01, ou Playlist 02 pulada nos primeiros 12s',
  },
  {
    nome: '7. Voto no último 1s (limitação conhecida)',
    duracaoMs: 400e3,
    eventos: [voto(faltando('p1', 1), V.A, 'a1')],
    ok: env => nomes(env).slice(0, 3).includes('Votada A'),
    esperado: 'Votada A no máximo depois de Playlist 02 (pode tocar 02 inteira)',
  },
  {
    nome: '8. Pulo manual (⏭) com voto esperando',
    duracaoMs: 300e3,
    eventos: [voto(tocando('p1', 40), V.A, 'a1'), { quando: tocando('p1', 60), acao: env => env.run('spotifyNext()') }],
    ok: env => comeca(env, ['Playlist 01', 'Votada A']) && env.sp.log[0].fim === 'pulada',
    esperado: 'Playlist 01 [pulada] → Votada A',
  },
  {
    nome: '9. Spotify sem resposta nos 30s finais',
    duracaoMs: 400e3,
    eventos: [
      voto(tocando('p1', 60), V.A, 'a1'),
      { quando: faltando('p1', 35), acao: env => { env.sp.falha = () => true; } },
      { quando: tocando('p2', 0.5), acao: env => { env.sp.falha = () => false; } },
    ],
    ok: env => comeca(env, ['Playlist 01', 'Playlist 02', 'Votada A']) && env.sp.log[1].fim === 'pulada' && env.sp.log[1].tocouS <= 12,
    esperado: 'Playlist 01 → Playlist 02 [pulada nos primeiros 12s] → Votada A',
  },
  {
    nome: '10. Voto depois que a música da playlist começou',
    duracaoMs: 520e3,
    eventos: [voto(tocando('p2', 5), V.A, 'a1')],
    ok: env => comeca(env, ['Playlist 01', 'Playlist 02', 'Votada A']) && env.sp.log[1].fim === 'fim',
    esperado: 'Playlist 01 → Playlist 02 (inteira, não é cortada) → Votada A',
  },
  {
    nome: '11. Pedir de novo uma música que já tocou',
    duracaoMs: 700e3,
    eventos: [voto(tocando('p1', 60), V.A, 'a1'), voto(tocando('p2', 60), V.A, 'a2')],
    ok: env => comeca(env, ['Playlist 01', 'Votada A', 'Playlist 02', 'Votada A']),
    esperado: 'Playlist 01 → Votada A → Playlist 02 → Votada A',
  },
  {
    nome: '12. ⏮ com voto esperando não corta a música',
    duracaoMs: 600e3,
    eventos: [voto(tocando('p2', 40), V.A, 'a1'), { quando: tocando('p2', 60), acao: env => env.run('spotifyPrev()') }],
    ok: env => comeca(env, ['Playlist 01', 'Playlist 02', 'Playlist 01', 'Votada A']) && env.sp.log[2].fim === 'fim',
    esperado: 'Playlist 01 → Playlist 02 [⏮] → Playlist 01 (inteira) → Votada A',
  },
];

// O painel checa os pedidos a cada N segundos (criarTickerSemPausa); usa o mesmo
// intervalo de cada versão testada.
function intervaloDoArquivo(arquivo) {
  const m = fs.readFileSync(arquivo, 'utf8').match(/criarTickerSemPausa\(enviarPedidosParaFila,\s*(\d+)\s*\*\s*1000\)/);
  return m ? Number(m[1]) * 1000 : 2000;
}

(async () => {
  const args = process.argv.slice(2);
  const arquivos = (args.length ? args : [path.join(__dirname, '..', 'index.html')]).map(a => path.resolve(a));
  const versoes = arquivos.map(a => ({ nome: path.basename(a), arquivo: a, tick: intervaloDoArquivo(a) }));
  const largura = Math.max(...versoes.map(v => v.nome.length), 6);

  const resultados = [];
  for (const c of CENARIOS) {
    const r = {};
    for (const v of versoes) {
      try {
        const env = await simular(v.arquivo, v.tick, c);
        r[v.nome] = { ok: c.ok(env), seq: seq(env), envios: env.sp.envios };
      } catch (e) { r[v.nome] = { ok: false, seq: 'ERRO: ' + e.message, envios: [] }; }
    }
    resultados.push({ c, r });
  }

  for (const { c, r } of resultados) {
    console.log('■ ' + c.nome);
    console.log('  esperado: ' + c.esperado);
    for (const v of versoes) {
      console.log(`  ${r[v.nome].ok ? '✔' : '✘'} ${versoes.length > 1 ? v.nome.padEnd(largura) + ' ' : ''}${r[v.nome].seq}`);
      for (const e of r[v.nome].envios) console.log(`      envio: "${e.musica}" durante "${e.duranteFaixa}" com ${e.restanteS}s restantes${e.travada ? ' (Spotify já tinha escolhido a próxima)' : ''}`);
    }
    console.log('');
  }

  console.log('RESUMO');
  if (versoes.length > 1) console.log(versoes.map(v => v.nome.padEnd(largura)).join(' | '));
  for (const { c, r } of resultados) console.log(versoes.map(v => (r[v.nome].ok ? 'passa' : 'FALHA').padEnd(largura)).join(' | ') + ' | ' + c.nome);

  const ultima = versoes[versoes.length - 1].nome;
  const falhas = resultados.filter(x => !x.r[ultima].ok).length;
  console.log(`\n${ultima}: ${CENARIOS.length - falhas}/${CENARIOS.length} cenários passaram.`);
  process.exitCode = falhas ? 1 : 0;
})();
