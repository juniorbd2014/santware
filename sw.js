// O que deixa o Santware instalado no celular e funcionando sem internet: na instalação, guardam-se no aparelho todos os
// arquivos do aplicativo; depois, tudo se abre do que está guardado. Os dados da pessoa não passam por aqui: ficam no
// banco do navegador, e este arquivo não os toca.
// `VERSAO` e `ARQUIVOS` são postos por `montar.py`; quando o aplicativo muda, a versão muda e o aparelho guarda tudo de novo.

const VERSAO = "15af61b1243a";
const ARQUIVOS = ["./", "index.html", "app.css", "app.js", "motor.js", "ouvido.js", "santware.zip", "pyodide/pyodide.mjs", "pyodide/pyodide.asm.mjs", "pyodide/pyodide.asm.wasm", "pyodide/python_stdlib.zip", "pyodide/pyodide-lock.json", "pyodide/sympy-1.14.0-py3-none-any.whl", "pyodide/mpmath-1.4.1-py3-none-any.whl", "pyodide/pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl", "fontes/STIXTwoMath-Regular.woff2", "icone-180.png", "icone-192.png", "icone-512.png", "manifest.webmanifest"];
const GUARDA = 'santware-' + VERSAO;
const TRANSCRICAO = 'ouvido-do-santware-2';        // não muda com a versão: a peça que transcreve não se baixa de novo

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(GUARDA).then((guarda) => guarda.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((nome) => (nome.startsWith('santware-') && nome !== GUARDA) || (nome.startsWith('ouvido-do-santware-') && nome !== TRANSCRICAO)).map((nome) => caches.delete(nome))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (evento) => {
  if (evento.request.method !== 'GET' || new URL(evento.request.url).origin !== self.location.origin) return;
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
  }).then(isolada));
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
