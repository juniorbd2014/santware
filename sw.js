// O que deixa o Santware instalado no celular e funcionando sem internet: na instalação, guardam-se no aparelho todos os
// arquivos do aplicativo; depois, tudo se abre do que está guardado. Os dados da pessoa não passam por aqui: ficam no
// banco do navegador, e este arquivo não os toca.
// `VERSAO` e `ARQUIVOS` são postos por `montar.py`; quando o aplicativo muda, a versão muda e o aparelho guarda tudo de novo.

const VERSAO = "0ec2b11a6a3e";
const ARQUIVOS = ["./", "index.html", "app.css", "app.js", "motor.js", "ouvido.js", "seletor.html", "jsQR.js", "santware.zip", "pyodide/pyodide.mjs", "pyodide/pyodide.asm.mjs", "pyodide/pyodide.asm.wasm", "pyodide/python_stdlib.zip", "pyodide/pyodide-lock.json", "pyodide/sympy-1.14.0-py3-none-any.whl", "pyodide/mpmath-1.4.1-py3-none-any.whl", "pyodide/pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl", "fontes/STIXTwoMath-Regular.woff2", "icone-180.png", "icone-192.png", "icone-512.png", "manifest.webmanifest"];
const RESUMOS = {"app.css": "127399048f6d3a95", "app.js": "6363cab5122328ae", "fontes/STIXTwoMath-Regular.woff2": "e623fcdb808e9a8a", "icone-180.png": "559db13e9b0dce9b", "icone-192.png": "dd1d3f00a4e45aa2", "icone-512.png": "81d025e92d3a2531", "index.html": "3ae9117a25b10940", "jsQR.js": "9ff42022fbfb3d93", "manifest.webmanifest": "64be9dcfaeceacea", "motor.js": "fef06aa03084fd70", "ouvido.js": "9d6735786af8913f", "pyodide/mpmath-1.4.1-py3-none-any.whl": "e5ebd537e74b9066", "pyodide/pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl": "e29838b7a756e4ee", "pyodide/pyodide-lock.json": "5dc2fc119108bc14", "pyodide/pyodide.asm.mjs": "22514b8be6980e28", "pyodide/pyodide.asm.wasm": "e14d49ceca9b4a0e", "pyodide/pyodide.mjs": "1bb8cc14f9405aaa", "pyodide/python_stdlib.zip": "2bd3394a145bfbbe", "pyodide/sympy-1.14.0-py3-none-any.whl": "61ea8bb98049ba1c", "santware.zip": "2f9510c6bded9c46", "seletor.html": "808569ef2bd98dda", "./": "3ae9117a25b10940"};                      // de cada arquivo, o resumo do que ele tem: o que não mudou não se baixa de novo
const GUARDA = 'santware-' + VERSAO;
const TRANSCRICAO = 'ouvido-do-santware-2';        // não muda com a versão: a peça que transcreve não se baixa de novo

// (do pesquisador, 28/12/2026: «No celular não está aparecendo essas novas atualizações») A versão nova guarda-se depressa e
// certa: o arquivo que não mudou é copiado da versão que já está no aparelho, e o que mudou vem do endereço, sem passar pelo
// que o navegador tinha guardado dele (que podia ser o velho).
self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const guarda = await caches.open(GUARDA);
    const antigas = (await caches.keys()).filter((nome) => nome.startsWith('santware-') && nome !== GUARDA);
    for (const arquivo of ARQUIVOS) {
      const chave = arquivo + '?r=' + (RESUMOS[arquivo] || VERSAO);
      let veio = null;
      for (const nome of antigas) {
        veio = await (await caches.open(nome)).match(chave);
        if (veio) break;
      }
      if (!veio) {
        veio = await fetch(arquivo, { cache: 'no-store' });
        if (!veio.ok) throw new Error('não veio: ' + arquivo);
      }
      await guarda.put(chave, veio);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((nome) => (nome.startsWith('santware-') && nome !== GUARDA) || (nome.startsWith('ouvido-do-santware-') && nome !== TRANSCRICAO)).map((nome) => caches.delete(nome))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (evento) => {
  if (evento.request.method !== 'GET' || new URL(evento.request.url).origin !== self.location.origin) return;
  if (new URL(evento.request.url).pathname.endsWith('/versao.txt')) {      // a página pergunta que versão está no aparelho
    return evento.respondWith(new Response(VERSAO, { headers: { 'Content-Type': 'text/plain' } }));
  }
  evento.respondWith(caches.open(GUARDA).then(async (guarda) => {
    const guardado = await guarda.match(evento.request, { ignoreSearch: true });
    if (guardado || !evento.request.url.includes('/transcricao/')) return guardado || fetch(evento.request);
    // a peça que transcreve (cerca de 280 MB) não vem na instalação: guarda-se no aparelho quando é usada pela primeira vez, e fica
    const ouvir = await caches.open(TRANSCRICAO);
    const tem = await ouvir.match(evento.request);
    if (tem) return tem;
    const veio = await fetch(evento.request);
    if (veio.ok) ouvir.put(evento.request, veio.clone()).catch(() => {});
    return veio;
  }).then((veio) => (new URL(evento.request.url).pathname.endsWith('/seletor.html') ? veio : isolada(veio))));   // o seletor do Google não abre numa página isolada
});

// Os dois cabeçalhos com que o navegador deixa a página usar vários núcleos do aparelho de uma vez (é o que encurta a
// transcrição). O endereço onde o Santware é publicado não os manda; por isso são postos aqui, em tudo o que passa por este
// arquivo. Na primeiríssima abertura ainda não valem: a transcrição roda, só que num núcleo.
function isolada(veio) {
  if (!veio || veio.status === 0 || veio.headers.has('Cross-Origin-Embedder-Policy')) return veio;
  const cabecalhos = new Headers(veio.headers);
  cabecalhos.set('Cross-Origin-Opener-Policy', 'same-origin');
  cabecalhos.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response(veio.body, { status: veio.status, statusText: veio.statusText, headers: cabecalhos });
}
