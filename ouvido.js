// O OUVIDO: a transcrição dos áudios gravados, dentro do aparelho (do pesquisador, 27/12/2026: «Coloque a função de
// transcrever os áudios gravados»). Roda num trabalhador à parte, só quando a pessoa pede. Nada sai do aparelho: o modelo
// que ouve (Whisper «small»; com o motor, cerca de 280 MB) é baixado do próprio endereço do Santware na primeira vez e fica guardado.
// A página manda o som em trechos de até 30 segundos (um canal, 16 mil amostras por segundo) e recebe o texto de cada um.

import { env, pipeline } from './transcricao/transformers.min.js';

const AQUI = new URL('./transcricao/', import.meta.url).href;
env.allowRemoteModels = false;                 // nada vem de outro site
env.allowLocalModels = true;
env.localModelPath = new URL('./transcricao/modelos/', import.meta.url).pathname;   // sem o «https://»: assim a biblioteca o lê como local
env.useBrowserCache = false;                   // quem guarda no aparelho é o sw.js
env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = AQUI;
// vários núcleos do aparelho de uma vez, quando a página deixa (o sw.js põe os cabeçalhos que o navegador exige para isto)
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1)) : 1;

// O arquivo grande do modelo é publicado em partes (o GitHub não aceita arquivo com mais de 100 MB): aqui elas se juntam de
// novo, uma atrás da outra, e a biblioteca recebe o arquivo inteiro. `partes.json` diz quais arquivos e o tamanho de cada parte.
const buscar = self.fetch.bind(self);
let asPartes = null;
async function buscarInteiro(pedido, mais) {
  const endereco = new URL(typeof pedido === 'string' ? pedido : pedido.url || String(pedido), self.location.href).href;
  if (!endereco.startsWith(AQUI)) return buscar(pedido, mais);
  asPartes ??= buscar(AQUI + 'partes.json').then((veio) => (veio.ok ? veio.json() : {})).catch(() => ({}));
  const tamanhos = (await asPartes)[endereco.slice(AQUI.length)];
  if (!tamanhos) return buscar(pedido, mais);
  let parte = 0, leitor = null;
  const corpo = new ReadableStream({
    async pull(saida) {
      for (;;) {
        if (!leitor) {
          if (parte === tamanhos.length) { saida.close(); return; }
          const veio = await buscar(`${endereco}.parte${parte}`);
          if (!veio.ok) throw new Error('uma parte da peça que transcreve não veio');
          leitor = veio.body.getReader();
          parte += 1;
        }
        const { done, value } = await leitor.read();
        if (done) { leitor = null; continue; }
        saida.enqueue(value);
        return;
      }
    },
  });
  return new Response(corpo, { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(tamanhos.reduce((a, b) => a + b, 0)) } });
}
self.fetch = buscarInteiro;
env.fetch = buscarInteiro;

let ouvinte = null;

function abrir() {
  const baixado = {};
  ouvinte ??= pipeline('automatic-speech-recognition', 'whisper-small', {
    device: 'wasm',
    dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' },
    progress_callback(passo) {
      if (passo.status !== 'progress' || !passo.total) return;
      baixado[passo.file] = [passo.loaded, passo.total];
      const [chegou, tudo] = Object.values(baixado).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
      if (tudo > 5e6) self.postMessage({ aviso: `Trazendo a peça que transcreve (só na primeira vez)… ${Math.round(100 * chegou / tudo)}%` });
    },
  }).catch((erro) => { ouvinte = null; throw erro; });
  return ouvinte;
}

let fila = Promise.resolve();

self.onmessage = ({ data }) => {
  fila = fila.then(async () => {
    try {
      const ouvir = await abrir();
      const saida = await ouvir(data.som, { language: 'portuguese', task: 'transcribe' });
      self.postMessage({ numero: data.numero, texto: (saida.text || '').trim() });
    } catch (erro) {
      self.postMessage({ numero: data.numero, erro: String(erro && erro.message ? erro.message : erro) });
    }
  });
};
