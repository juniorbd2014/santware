// O que deixa o Santware instalado no celular e funcionando sem internet: na instalação, guardam-se no aparelho todos os
// arquivos do aplicativo; depois, tudo se abre do que está guardado. Os dados da pessoa não passam por aqui: ficam no
// banco do navegador, e este arquivo não os toca.
// `VERSAO` e `ARQUIVOS` são postos por `montar.py`; quando o aplicativo muda, a versão muda e o aparelho guarda tudo de novo.

const VERSAO = "a3929aeee11a";
const ARQUIVOS = ["./", "index.html", "app.css", "app.js", "motor.js", "santware.zip", "pyodide/pyodide.mjs", "pyodide/pyodide.asm.mjs", "pyodide/pyodide.asm.wasm", "pyodide/python_stdlib.zip", "pyodide/pyodide-lock.json", "pyodide/sympy-1.14.0-py3-none-any.whl", "pyodide/mpmath-1.4.1-py3-none-any.whl", "pyodide/pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl", "fontes/STIXTwoMath-Regular.woff2", "icone-180.png", "icone-192.png", "icone-512.png", "manifest.webmanifest"];
const GUARDA = 'santware-' + VERSAO;

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(GUARDA).then((guarda) => guarda.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((nome) => nome.startsWith('santware-') && nome !== GUARDA).map((nome) => caches.delete(nome))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (evento) => {
  if (evento.request.method !== 'GET' || new URL(evento.request.url).origin !== self.location.origin) return;
  evento.respondWith(caches.open(GUARDA).then(async (guarda) => {
    const guardado = await guarda.match(evento.request, { ignoreSearch: true });
    return guardado || fetch(evento.request);
  }));
});
