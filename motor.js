// O MOTOR: o Python do Santware, dentro do navegador, num trabalhador à parte (a tela não trava enquanto ele pensa).
// A página manda um pedido com um número e recebe a resposta com o mesmo número.
//   agir      a ação da pessoa e o que está escrito nos campos → a tela inteira, em texto (JSON)
//   previa    os blocos da descrição que se escreve → o desenho das equações e os valores das planilhas
//   escrever  um arquivo que a pessoa escolheu no aparelho → fica na pasta temporária, e volta o caminho
//   ler       um arquivo guardado → os bytes dele
// O que se guarda fica em /guardado, que é o banco do navegador (IndexedDB) deste aparelho.

import { loadPyodide } from './pyodide/pyodide.mjs';

const GUARDADO = '/guardado', TEMPORARIO = '/tmp/santware';
let py, ponte, aplicativo, comCalculo = false, chegando = 0;

const avisar = (aviso) => self.postMessage({ aviso });

function sincronizar(doBanco) {
  return new Promise((feito, falhou) => py.FS.syncfs(doBanco, (erro) => (erro ? falhou(erro) : feito())));
}

const pronto = (async () => {
  avisar('Abrindo o Santware…');
  py = await loadPyodide({ indexURL: new URL('./pyodide/', import.meta.url).href });
  py.FS.mkdirTree(GUARDADO);
  py.FS.mount(py.FS.filesystems.IDBFS, {}, GUARDADO);
  await sincronizar(true);
  const pacote = await (await fetch(new URL('./santware.zip', import.meta.url))).arrayBuffer();
  py.unpackArchive(pacote, 'zip', { extractDir: '/santware' });
  py.runPython(`import sys\nsys.path[:0] = ['/santware', '/santware/celular']`);
  ponte = py.pyimport('ponte');
  aplicativo = ponte.abrir(GUARDADO + '/dados', GUARDADO + '/biblia/NAA.json', TEMPORARIO);
  py.loadPackage('pillow', { messageCallback() {} }).then(() => ponte.chegou_o_pillow()).catch(() => {});   // para comparar as imagens
})();

async function comOCalculo(fazer, deNovo) {
  // A conta pede o sympy, que é grande: só se carrega na primeira vez em que uma tela precisa dele.
  try {
    return fazer();
  } catch (erro) {
    if (comCalculo || !String(erro).includes('PrecisaDoCalculo')) throw erro;
    avisar('Carregando a peça de cálculo (só na primeira conta)…');
    await py.loadPackage('sympy', { messageCallback() {} });
    comCalculo = true;
    const feito = (deNovo || fazer)();
    avisar('');
    return feito;
  }
}

let fila = Promise.resolve();

self.onmessage = (evento) => {
  const { numero, o_que: oQue, ...pedido } = evento.data;
  fila = fila.then(async () => {
    try {
      await pronto;
      let resposta, passar = [];
      if (oQue === 'agir') {
        resposta = await comOCalculo(() => ponte.agir_em_texto(aplicativo, JSON.stringify(pedido)), () => aplicativo.tela());
        await sincronizar(false);
      } else if (oQue === 'previa') {
        resposta = await comOCalculo(() => ponte.previa_em_texto(JSON.stringify(pedido.blocos)));
      } else if (oQue === 'escrever') {
        chegando += 1;
        const pasta = `${TEMPORARIO}/chegou/${chegando}`;
        py.FS.mkdirTree(pasta);
        resposta = `${pasta}/${pedido.nome.replace(/[\\/:*?"<>|]/g, '_')}`;
        py.FS.writeFile(resposta, new Uint8Array(pedido.bytes));
      } else if (oQue === 'ler') {
        resposta = py.FS.readFile(pedido.caminho).buffer;
        passar = [resposta];
      }
      self.postMessage({ numero, resposta }, passar);
    } catch (erro) {
      self.postMessage({ numero, erro: String(erro && erro.message ? erro.message : erro) });
    }
  });
};
