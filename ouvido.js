// O OUVIDO: a transcrição dos áudios gravados, dentro do aparelho (do pesquisador, 27/12/2026: «Coloque a função de
// transcrever os áudios gravados»). Roda num trabalhador à parte, só quando a pessoa pede. Nada sai do aparelho: o modelo
// que ouve (Whisper «base»; com o motor, cerca de 105 MB) é baixado do próprio endereço do Santware na primeira vez e fica guardado.
// A página manda o som em trechos de até 30 segundos (um canal, 16 mil amostras por segundo) e recebe o texto de cada um.

import { env, pipeline } from './transcricao/transformers.min.js';

const AQUI = new URL('./transcricao/', import.meta.url).href;
env.allowRemoteModels = false;                 // nada vem de outro site
env.allowLocalModels = true;
env.localModelPath = new URL('./transcricao/modelos/', import.meta.url).pathname;   // sem o «https://»: assim a biblioteca o lê como local
env.useBrowserCache = false;                   // quem guarda no aparelho é o sw.js
env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = AQUI;

let ouvinte = null;

function abrir() {
  const baixado = {};
  ouvinte ??= pipeline('automatic-speech-recognition', 'whisper-base', {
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
