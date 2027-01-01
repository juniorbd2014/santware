// A PÁGINA do Santware no celular. Ela não decide nada: recebe do motor (o Python, em `motor.js`) a tela em peças e as põe
// à vista; o que a pessoa faz volta para o motor como uma ação, com o que está escrito nos campos.
// Aqui ficam só as coisas de tela: as peças, o campo da descrição (texto, equação, planilha), as teclas do MathCad no
// teclado do celular, os arquivos do aparelho e a gravação de áudio.
'use strict';

// ---------- a volta do Google (antes de tudo: a ficha de entrada do Drive chega no endereço e sai dele) ----------

const GUARDA_DA_SINCRONIZACAO = 'santware-sincronizacao';
const sinc = (() => { try { return JSON.parse(localStorage.getItem(GUARDA_DA_SINCRONIZACAO)) || {}; } catch (_e) { return {}; } })();
const guardarASinc = () => { try { localStorage.setItem(GUARDA_DA_SINCRONIZACAO, JSON.stringify(sinc)); } catch (_e) { /* sem lugar */ } };
const ESTE_ENDERECO = location.origin + location.pathname.replace(/index\.html$/, '');

// (do pesquisador, 28/12/2026) «Cada santuário deve ter um link que pode ser compartilhado»: cada santuário compartilhado tem
// a sua ligação com o Drive, em `sinc.outros[número]` (o ID do cliente e a chave de quem compartilhou, o arquivo, a ficha);
// a do santuário principal continua em `sinc`.
const aLigacao = (id) => (id == null ? sinc : (sinc.outros || {})[id] || null);

(() => {
  if (!location.hash.includes('state=')) return;
  const veio = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  if (!sinc.pedido || veio.get('state') !== sinc.pedido) return;
  const ligacao = aLigacao(sinc.pedidoDe || null) || sinc;
  delete sinc.pedido;
  delete sinc.pedidoDe;
  if (veio.get('access_token')) {
    Object.assign(ligacao, { ficha: veio.get('access_token'), vence: Date.now() + (Number(veio.get('expires_in')) || 3600) * 1000 - 60000,
      erro: '' });
    if (ligacao === sinc || ligacao.arquivoVisto) ligacao.ligado = true;   // o convidado só fica ligado depois de confirmar o arquivo
  } else {
    Object.assign(ligacao, { ficha: null, erro: veio.get('error') === 'access_denied'
      ? 'A permissão não foi dada, e a sincronização ficou desligada.'
      : 'O Google pede que você entre de novo: toque em «Ligar ao Google Drive».' });
    if (ligacao === sinc) ligacao.ligado = false;
  }
  guardarASinc();
})();

function oConviteDe(codigo) {
  // O que vem depois de `?entrar=` no link de um santuário (em base64, o que o convidado precisa), conferido.
  try {
    const bytes = Uint8Array.from(atob(codigo.replace(/-/g, '+').replace(/_/g, '/')), (letra) => letra.charCodeAt(0));
    const convite = JSON.parse(new TextDecoder().decode(bytes));
    if (!/^[0-9a-f]{12}$/.test(convite.i) || !/^[A-Za-z0-9_-]{10,200}$/.test(convite.f) || (convite.k !== undefined && !/^[A-Za-z0-9_-]{20,200}$/.test(convite.k))
      || !/^[A-Za-z0-9_.-]{10,200}\.apps\.googleusercontent\.com$/.test(convite.c) || typeof convite.n !== 'string') throw new Error('forma');
    return { i: convite.i, n: convite.n.slice(0, 80), f: convite.f, c: convite.c, k: convite.k || '', codigo, passo: 'novo' };
  } catch (_e) {
    return null;
  }
}

(() => {
  // Aberta por um link de santuário: o convite sai do endereço e fica guardado até a pessoa entrar.
  const codigo = new URLSearchParams(location.search).get('entrar');
  if (!codigo) return;
  history.replaceState(null, '', location.pathname);
  sinc.convite = oConviteDe(codigo) || { erro: 'Esse link não é de um santuário do Santware.' };
  guardarASinc();
})();

// ---------- a conversa com o motor ----------

const motor = new Worker('motor.js', { type: 'module' });
const esperas = new Map();
let pedidos = 0;

motor.onmessage = ({ data }) => {
  if ('aviso' in data) return avisar(data.aviso);
  const espera = esperas.get(data.numero);
  esperas.delete(data.numero);
  if (!espera) return;
  if (data.erro) espera.falhou(new Error(data.erro));
  else espera.feito(data.resposta);
};
motor.onerror = (erro) => avisar('O Santware não pôde abrir: ' + (erro.message || 'o motor falhou'), true);

function pedir(oQue, pedido = {}, passar = []) {
  return new Promise((feito, falhou) => {
    pedidos += 1;
    esperas.set(pedidos, { feito, falhou });
    motor.postMessage({ numero: pedidos, o_que: oQue, ...pedido }, passar);
  });
}

// ---------- as peças pequenas ----------

const $ = (id) => document.getElementById(id);

function el(nome, classe, texto) {
  const no = document.createElement(nome);
  if (classe) no.className = classe;
  if (texto !== undefined) no.textContent = texto;
  return no;
}

function botao(texto, tipo, aoTocar) {
  const no = el('button', 'botao ' + (tipo || 'secundario'), texto);
  no.type = 'button';
  no.addEventListener('click', aoTocar);
  return no;
}

// (do pesquisador, 28/12/2026: «Antes aparecia um aviso quando havia uma atualização») O aviso da versão nova não se perde:
// outro recado passa por cima dele só enquanto dura, e ele volta; fica até a pessoa tocar nele.
var haNova = false;
const AVISO_DA_NOVA = 'Há uma versão nova do Santware. Guarde o que estiver escrevendo e toque aqui para atualizar.';

function avisar(texto, fica) {
  const aviso = $('aviso');
  if (!texto && haNova) { texto = AVISO_DA_NOVA; fica = true; }
  aviso.textContent = texto || '';
  aviso.hidden = !texto;
  clearTimeout(avisar.depois);
  if (texto && !fica) avisar.depois = setTimeout(() => avisar(''), 20000);
}

const esperar = (fazer, quanto) => {
  let depois;
  return (...partes) => { clearTimeout(depois); depois = setTimeout(() => fazer(...partes), quanto); };
};

function crescer(area) {
  area.style.height = 'auto';
  area.style.height = area.scrollHeight + 2 + 'px';
}

// ---------- a tela ----------

let campos = new Map();        // de cada campo à vista, por chave, como se lê o que está escrito nele
let documentos = new Map();    // os campos de descrição à vista, por chave (a gravação escreve neles)
let tela = null;

function escritos() {
  const lidos = {};
  for (const [chave, ler] of campos) lidos[chave] = ler();
  return lidos;
}

async function agir(acao) {
  if (acao[0] === 'abrir_a_sincronizacao' && acao[1] == null) acao = [acao[0], oEstadoDaSinc()];   // a folha mostra como está a ligação
  try {
    mostrar(JSON.parse(await pedir('agir', { acao, campos: escritos() })));
  } catch (erro) {
    dizer({ texto: 'Não foi possível: ' + erro.message, cor: 'vermelho' });
  }
}

const redesenhar = esperar(() => agir(['redesenhar']), 350);

function dizer(recado) {
  for (const no of [$('recado'), $('recado-da-folha')]) {
    no.textContent = recado.texto || '';
    no.className = 'cor-' + recado.cor;
  }
}

function mostrar(nova) {
  // o campo em que se está escrevendo continua com o que tem e com o cursor onde estava
  const ativo = document.activeElement;
  const foco = ativo && ativo.dataset && ativo.dataset.chave
    ? { chave: ativo.dataset.chave, valor: ativo.value, de: ativo.selectionStart, ate: ativo.selectionEnd } : null;
  const rolado = [window.scrollY, $('folha').scrollTop];
  tela = nova;
  if (gravando) gravando.aVista = false;
  campos = new Map();
  documentos = new Map();
  $('titulo').textContent = tela.titulo;
  $('passagem').textContent = tela.conta || '';
  $('desfazer').disabled = !tela.desfazer;
  $('refazer').disabled = !tela.refazer;
  dizer(tela.recado);

  const pagina = $('pagina');
  pagina.replaceChildren();
  if (tela.no_detalhe) pagina.append(botao('‹ Voltar à lista', 'volta', () => agir(['voltar'])));
  else pagina.append(aCabecaDoLugar());
  montar(tela.pecas, pagina);

  const folha = $('folha');
  folha.hidden = !tela.folha;
  document.body.classList.toggle('com-folha', !!tela.folha);
  $('pecas-da-folha').replaceChildren();
  if (tela.folha) {
    $('titulo-da-folha').textContent = tela.folha.titulo;
    montar(tela.folha.pecas, $('pecas-da-folha'));
  }
  oMenu();
  if (gravando && !gravando.aVista && !gravando.parou) largarAGravacao();

  const efeito = tela.efeito || {};
  if (efeito.tipo === 'topo') (tela.folha ? folha : window).scrollTo(0, 0);
  if (efeito.tipo === 'fim') {                                  // no chat, a mensagem enviada fica à vista
    const ultimo = [...document.querySelectorAll('.balao')].pop();
    if (ultimo) ultimo.scrollIntoView({ block: 'center' });
  }
  else { window.scrollTo(0, rolado[0]); folha.scrollTop = rolado[1]; }
  if (foco && efeito.tipo !== 'focar') {
    const mesmo = document.querySelector(`[data-chave='${CSS.escape(foco.chave)}']`);
    if (mesmo && 'value' in mesmo && mesmo.type !== 'checkbox') {
      mesmo.value = foco.valor;
      mesmo.focus({ preventScroll: true });
      try { mesmo.setSelectionRange(foco.de, foco.ate); } catch (_e) { /* a caixa de escolha não tem cursor */ }
    }
  }
  if (efeito.tipo === 'focar') {
    const alvo = document.querySelector(`[data-chave='${CSS.escape(efeito.chave)}']`);
    if (alvo) { (alvo.querySelector('textarea, input') || alvo).focus(); alvo.scrollIntoView({ block: 'center' }); }
  }
  if (efeito.tipo === 'confirmar') perguntar(efeito.pergunta, () => agir(efeito.acao));
  if (efeito.tipo === 'ver' || efeito.tipo === 'entregar') entregar(efeito);
  if (efeito.tipo === 'drive') pedidoAoDrive(efeito);
  if (efeito.tipo === 'compartilhar') compartilhar(efeito);
  if (efeito.tipo === 'entrou') renovarAFicha(efeito.id);
  if (efeito.tipo === 'leitor') lerOCodigo();
  depoisDeMudar();
  const destacado = document.querySelector('.versiculo.destacado');
  if (destacado && efeito.tipo === 'topo') destacado.scrollIntoView({ block: 'center' });
}

function aCabecaDoLugar() {
  const cabeca = el('div', 'do-lugar');
  cabeca.append(el('p', 'texto cor-apagado letra-miuda', tela.passagem));
  if (tela.links) {
    const linha = el('p', 'links');
    linha.append(el('b', '', tela.links.rotulo + ' '));
    for (const passagem of tela.links.passagens) {
      const link = el('a', 'nome', passagem.nome);
      link.addEventListener('click', () => agir(passagem.acao));
      linha.append(link, ' ');
    }
    cabeca.append(linha, el('p', 'texto cor-apagado letra-miuda', tela.links.inscricao));
  }
  return cabeca;
}

function montar(pecas, onde) {
  for (const peca of pecas) {
    const no = PECAS[peca.t](peca);
    if (no) onde.append(no);
  }
  for (const area of onde.querySelectorAll('textarea')) crescer(area);
}

// (do pesquisador, 28/12/2026) «tenha três pontinhos na frente que ao clicar aparece a opção de excluir»
function fecharOsPontinhos() {
  document.querySelectorAll('.pontinhos .menu').forEach((no) => no.remove());
}
document.addEventListener('click', fecharOsPontinhos);

function pontinhos(acao, opcoes) {
  const caixa = el('span', 'pontinhos');
  const tres = el('a', 'tres', '⋮');
  tres.setAttribute('role', 'button');
  tres.setAttribute('aria-label', 'mais opções');
  tres.addEventListener('click', (evento) => {
    evento.stopPropagation();
    const aberto = caixa.querySelector('.menu');
    fecharOsPontinhos();
    if (aberto) return;
    const menu = el('span', 'menu');
    for (const [nome, outra] of opcoes || []) {
      const opcao = el('a', 'opcao-do-menu', nome);
      opcao.addEventListener('click', (outro) => { outro.stopPropagation(); fecharOsPontinhos(); agir(outra); });
      menu.append(opcao);
    }
    const excluir = el('a', 'excluir', 'Excluir');
    excluir.addEventListener('click', (outro) => { outro.stopPropagation(); fecharOsPontinhos(); agir(acao); });
    menu.append(excluir);
    caixa.append(menu);
  });
  caixa.append(tres);
  return caixa;
}

const PECAS = {
  // (do pesquisador, 28/12/2026) «o link do github e o QRCode em uma aba do aplicativo para qualquer pessoa instalar»
  qr(peca) {
    const borda = 4, lado = peca.linhas.length + 2 * borda, ponto = 6;
    const desenho = document.createElement('canvas');
    desenho.className = 'qr' + (peca.linhas.length > 45 ? ' grande' : '');   // o do link de um santuário tem mais quadrados
    desenho.width = desenho.height = lado * ponto;
    const tinta = desenho.getContext('2d');
    tinta.fillStyle = '#ffffff';
    tinta.fillRect(0, 0, desenho.width, desenho.height);
    tinta.fillStyle = '#000000';
    peca.linhas.forEach((linha, y) => {
      for (let x = 0; x < linha.length; x += 1) {
        if (linha[x] === '1') tinta.fillRect((x + borda) * ponto, (y + borda) * ponto, ponto, ponto);
      }
    });
    return desenho;
  },

  endereco(peca) {
    const caixa = el('div', 'endereco');
    const link = el('a', 'nome', peca.texto);
    link.href = peca.texto;
    link.target = '_blank';
    link.rel = 'noopener';
    caixa.append(link);
    const botoes = el('div', 'fileira');
    const copiar = botao('Copiar o link', 'secundario', async () => {
      try { await navigator.clipboard.writeText(peca.texto); copiar.textContent = 'Copiado'; } catch (erro) { copiar.textContent = 'Não foi possível copiar'; }
    });
    botoes.append(copiar);
    if (navigator.share) {
      botoes.append(botao('Compartilhar', 'principal', () => { navigator.share({ title: 'Santware', url: peca.texto }).catch(() => {}); }));
    }
    caixa.append(botoes);
    return caixa;
  },

  texto(peca) {
    const no = el('p', `texto cor-${peca.cor} letra-${peca.letra}`, peca.texto);
    if (peca.acima) no.style.marginTop = peca.acima + 'px';
    if (!peca.pontinhos) return no;
    const linha = el('div', 'texto-com-pontinhos');
    linha.append(no, pontinhos(peca.pontinhos.excluir, peca.pontinhos.opcoes));
    return linha;
  },

  balao(peca) {
    const balao = el('div', 'balao de-' + peca.lado);
    const cabecalho = el('div', 'cabecalho', peca.cabecalho);
    if (peca.tirar) cabecalho.append(' ', pontinhos(peca.tirar));
    balao.append(cabecalho);
    if (peca.titulo) {
      const titulo = el(peca.acao ? 'a' : 'div', 'titulo', peca.titulo);
      if (peca.acao) titulo.addEventListener('click', () => agir(peca.acao));
      balao.append(titulo);
    }
    if (peca.texto) balao.append(el('div', 'dito', peca.texto));
    return balao;
  },

  link(peca) {
    const linha = el('div', 'link');
    const nome = el(peca.acao ? 'a' : 'span', 'nome', peca.texto);
    if (peca.acao) nome.addEventListener('click', () => agir(peca.acao));
    linha.append(nome);
    if (peca.tirar) linha.append(pontinhos(peca.tirar, peca.opcoes));
    if (peca.transcrever) {
      const ouvir = el('a', 'tirar', 'transcrever');
      ouvir.addEventListener('click', () => transcrever(peca.transcrever));
      linha.append(ouvir);
    }
    return linha;
  },

  botoes(peca) {
    const fileira = el('div', 'fileira');
    for (const um of peca.botoes) fileira.append(botao(um.texto, um.tipo, () => agir(um.acao)));
    return fileira;
  },

  grade(peca) {
    const grade = el('div', 'grade' + (peca.largos ? ' largos' : ''));
    for (const um of peca.botoes) grade.append(botao(um.texto, 'secundario', () => agir(um.acao)));
    return grade;
  },

  item(peca) {
    const no = el('button', 'item' + (peca.escolhida ? ' escolhida' : ''));
    no.type = 'button';
    no.append(el('span', 'nome', peca.nome));
    if (peca.estado) no.append(el('span', 'estado', peca.estado));
    no.addEventListener('click', () => agir(peca.acao));
    if (!peca.excluir) return no;
    const linha = el('div', 'linha-do-item');
    linha.append(no, pontinhos(peca.excluir, peca.opcoes));
    return linha;
  },

  achado(peca) {
    const linha = el('div', 'achado');
    linha.append(el('span', 'pontos' + (peca.forte ? ' forte' : ''), peca.pontos));
    const nome = el('a', 'nome', peca.texto);
    nome.addEventListener('click', () => agir(peca.acao));
    linha.append(nome);
    if (peca.lado) {
      const lado = el(peca.lado.acao ? 'a' : 'span', 'lado', peca.lado.texto);
      if (peca.lado.acao) lado.addEventListener('click', () => agir(peca.lado.acao));
      linha.append(lado);
    }
    return linha;
  },

  campo(peca) {
    const caixa = el('label', 'campo');
    caixa.append(el('span', 'titulo-do-campo', peca.titulo));
    const entrada = el(peca.linhas > 1 ? 'textarea' : 'input');
    if (peca.linhas > 1) entrada.rows = peca.linhas;
    else { entrada.type = 'text'; entrada.enterKeyHint = peca.enter ? 'go' : 'done'; }
    entrada.value = peca.valor;
    entrada.dataset.chave = peca.chave;
    campos.set(peca.chave, () => entrada.value);
    entrada.addEventListener('input', () => {
      if (peca.linhas > 1) crescer(entrada);
      if (peca.ao_digitar) redesenhar();
    });
    if (peca.linhas === 1) {
      entrada.addEventListener('keydown', (evento) => {
        if (evento.key !== 'Enter') return;
        evento.preventDefault();
        if (peca.enter) agir(peca.enter);
        else entrada.blur();
      });
    }
    caixa.append(entrada);
    return caixa;
  },

  escolha(peca) {
    const caixa = el('select', 'escolha');
    caixa.dataset.chave = peca.chave;
    for (const [valor, nome] of peca.opcoes) {
      const opcao = el('option', '', nome);
      opcao.value = JSON.stringify(valor);
      opcao.selected = valor === peca.valor;
      caixa.append(opcao);
    }
    campos.set(peca.chave, () => JSON.parse(caixa.value));
    if (peca.ao_mudar) caixa.addEventListener('change', () => agir(peca.ao_mudar));
    return caixa;
  },

  chave(peca) {
    const caixa = el('label', 'chave');
    const marca = el('input');
    marca.type = 'checkbox';
    marca.checked = peca.valor;
    marca.dataset.chave = peca.chave;
    campos.set(peca.chave, () => marca.checked);
    if (peca.ao_mudar) marca.addEventListener('change', () => agir(peca.ao_mudar));
    caixa.append(marca, el('span', 'trilho'), el('span', '', peca.texto));
    return caixa;
  },

  opcoes(peca) {
    const caixa = el('div', 'opcoes');
    let escolhido = peca.valor;
    campos.set(peca.chave, () => escolhido);
    for (const [valor, nome] of peca.opcoes) {
      const linha = el('label', 'opcao');
      const marca = el('input');
      marca.type = 'radio';
      marca.name = peca.chave;
      marca.checked = valor === peca.valor;
      marca.addEventListener('change', () => { escolhido = valor; if (peca.ao_mudar) agir(peca.ao_mudar); });
      linha.append(marca, el('span', '', nome));
      caixa.append(linha);
    }
    return caixa;
  },

  lido(peca) {
    const no = el('div', 'lido cor-' + peca.cor);
    no.innerHTML = peca.html;      // é o Python do próprio Santware que o escreve, com o texto da pessoa já protegido
    if (peca.marcar !== null && peca.marcar !== undefined) {       // aqui se marca um trecho, para classificar
      no.dataset.marcar = peca.marcar;
      no.classList.add('marcavel');
    }
    return no;
  },

  versiculos(peca) {
    const no = el('div', 'versiculos');
    for (const [numero, texto, destacado] of peca.versos) {
      const verso = el('p', 'versiculo' + (destacado ? ' destacado' : ''));
      verso.append(el('sup', '', String(numero)), ' ' + texto);
      no.append(verso);
    }
    return no;
  },

  arquivos(peca) {
    return escolhaDeArquivos(peca.texto, peca.varios, (caminhos) => agir([...peca.acao, caminhos]), 'botao secundario');
  },

  documento(peca) { return campoDaDescricao(peca); },

  equacoes(peca) {
    const parte = parteDeEquacao(peca.valor, esperar(async () => {
      const mostra = JSON.parse(await pedir('previa', { blocos: [{ tipo: 'equacao', texto: parte.ler().texto }] }));
      parte.previa(mostra[0]);
    }, 350));
    parte.area.dataset.chave = peca.chave;
    campos.set(peca.chave, () => parte.ler().texto);
    if (peca.valor.trim()) parte.aoMudar();
    return parte.no;
  },

  gravador(peca) { return gravador(peca); },
};

// ---------- classificar o trecho marcado (do pesquisador, 28/12/2026) ----------
// «Primeiro eu seleciono a parte da descrição que quero classificar (marcar o texto), depois eu escolho se é problema ou outros.»
// Marcado um trecho na descrição da experiência, as classes aparecem embaixo da tela; tocar numa leva o trecho ao departamento.

const CLASSES = [['problema', 'Problema'], ['conversa', 'Conversa com Deus'], ['descricao', 'Descrição'], ['planejamento', 'Planejamento']];
let marcado = null;
const barraDasClasses = el('div');
barraDasClasses.id = 'classes';
barraDasClasses.hidden = true;
barraDasClasses.addEventListener('pointerdown', (evento) => evento.preventDefault());     // tocar na barra não desfaz a marca
document.body.append(barraDasClasses);

function verOTrechoMarcado() {
  const escolha = document.getSelection();
  const texto = escolha ? escolha.toString().trim() : '';
  let no = texto && escolha.anchorNode ? escolha.anchorNode : null;
  if (no && no.nodeType !== 1) no = no.parentElement;
  no = no ? no.closest('[data-marcar]') : null;
  if (!no) { marcado = null; barraDasClasses.hidden = true; return; }
  marcado = { numero: Number(no.dataset.marcar), texto };
  barraDasClasses.replaceChildren(el('div', 'trecho', '«' + (texto.length > 70 ? texto.slice(0, 70) + '…' : texto) + '» já é:'));
  for (const [classe, nome] of CLASSES) {
    const botao = el('button', 'botao secundario', nome);
    botao.type = 'button';
    botao.addEventListener('click', () => {
      const { numero, texto: trecho } = marcado || {};
      barraDasClasses.hidden = true;
      if (document.getSelection()) document.getSelection().removeAllRanges();
      if (trecho) agir(['classificar', numero, classe, trecho]);
    });
    barraDasClasses.append(botao);
  }
  barraDasClasses.hidden = false;
  // o menu fica junto do trecho marcado: logo abaixo dele (depois das alças de marcar) ou, se não couber, acima
  const lugar = escolha.getRangeAt(0).getBoundingClientRect();
  const altura = barraDasClasses.offsetHeight;
  let topo = lugar.bottom + 34;
  if (topo + altura > window.innerHeight - 8) topo = lugar.top - altura - 56;
  barraDasClasses.style.top = Math.max(8, Math.min(topo, window.innerHeight - altura - 8)) + 'px';
}
let esperaDaMarca = null;
document.addEventListener('selectionchange', () => { clearTimeout(esperaDaMarca); esperaDaMarca = setTimeout(verOTrechoMarcado, 300); });

// ---------- o menu ----------

function oMenu() {
  const menu = $('menu');
  menu.replaceChildren(el('div', 'nome-do-santware', 'Santware ' + tela.versao + (montagem ? ' · ' + montagem : '')));
  for (const um of tela.menu) {
    const linha = el('button', 'do-menu' + (um.aberto ? ' aberto' : ''));
    linha.type = 'button';
    linha.append(el('span', '', um.nome));
    if (um.numero !== null) linha.append(el('b', '', String(um.numero)));
    linha.addEventListener('click', () => { fecharOMenu(); agir(['abrir', um.lugar]); });
    menu.append(linha);
  }
  menu.append(el('hr'));
  for (const [nome, acao] of [['Santuário: ' + (tela.santuario || ''), ['abrir_os_santuarios']], ['Bíblia', ['abrir_a_biblia']], ['Manual e metodologia', ['abrir_o_manual']],
    ['Levar os dados para outro aparelho', ['levar_dados']], ['Instalar em outro celular', ['abrir_o_instalar']]]) {
    const linha = el('button', 'do-menu', nome);
    linha.type = 'button';
    linha.addEventListener('click', () => { fecharOMenu(); agir(acao); });
    menu.append(linha);
  }
  const quantas = tela.sincronizacao && tela.sincronizacao.conflitos;
  const sincronizacao = el('button', 'do-menu', 'Sincronização com o computador' + (quantas ? ` (${quantas} para escolher)` : ''));
  sincronizacao.type = 'button';
  sincronizacao.addEventListener('click', () => { fecharOMenu(); agir(['abrir_a_sincronizacao', oEstadoDaSinc()]); });
  menu.append(sincronizacao);
  menu.append(escolhaDeArquivos('Trazer os dados de outro aparelho', false, (caminhos) => { fecharOMenu(); agir(['trazer_dados', caminhos]); },
    'do-menu', '.zip,application/zip'));
}

function fecharOMenu() { $('menu').hidden = true; $('fundo-do-menu').hidden = true; }

$('abrir-menu').addEventListener('click', () => { $('menu').hidden = false; $('fundo-do-menu').hidden = false; });
$('fundo-do-menu').addEventListener('click', fecharOMenu);
$('desfazer').addEventListener('click', () => agir(['desfazer']));
$('refazer').addEventListener('click', () => agir(['refazer']));
$('fechar-a-folha').addEventListener('click', () => agir(['fechar_a_folha']));

// o botão de voltar do aparelho fecha o que está por cima, depois volta à lista
history.pushState({ santware: true }, '');
window.addEventListener('popstate', () => {
  const visor = document.querySelector('.visor');
  if (!$('pergunta').hidden) $('pergunta').hidden = true;
  else if (visor) visor.remove();
  else if (!$('menu').hidden) fecharOMenu();
  else if (tela && tela.folha) agir(['fechar_a_folha']);
  else if (tela && tela.no_detalhe) agir(['voltar']);
  else return;                                         // na lista, o voltar sai do Santware
  history.pushState({ santware: true }, '');
});

// ---------- a pergunta de antes de apagar ----------

function perguntar(pergunta, sim, nao) {
  $('texto-da-pergunta').textContent = pergunta;
  const fecha = () => { $('pergunta').hidden = true; };
  $('botoes-da-pergunta').replaceChildren(botao('Não', 'secundario', () => { fecha(); if (nao) nao(); }), botao('Sim', 'ruim', () => { fecha(); sim(); }));
  $('pergunta').hidden = false;
}

// ---------- os arquivos do aparelho ----------

function escolhaDeArquivos(texto, varios, aoEscolher, classe, aceita) {
  const caixa = el('label', classe + ' de-arquivo', texto);
  const entrada = el('input');
  entrada.type = 'file';
  entrada.multiple = !!varios;
  if (aceita) entrada.accept = aceita;
  entrada.addEventListener('change', async () => {
    if (!entrada.files.length) return;
    avisar('Recebendo o arquivo…');
    try {
      const caminhos = [];
      for (const arquivo of entrada.files) caminhos.push(await guardarNoMotor(arquivo.name, await arquivo.arrayBuffer()));
      avisar('');
      aoEscolher(caminhos);
    } catch (erro) {
      avisar('O arquivo não pôde ser recebido: ' + erro.message);
    }
    entrada.value = '';
  });
  caixa.append(entrada);
  return caixa;
}

const guardarNoMotor = (nome, bytes) => pedir('escrever', { nome, bytes }, [bytes]);

const TIPOS = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
  svg: 'image/svg+xml', heic: 'image/heic', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg',
  oga: 'audio/ogg', opus: 'audio/ogg', weba: 'audio/webm', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json', zip: 'application/zip' };

async function entregar(efeito) {
  // O arquivo guardado, ou o santuário que se leva: mostra-se o que a página sabe mostrar, e ele vai para o aparelho pelo
  // «Compartilhar» ou pelo «Baixar».
  let bytes;
  try {
    bytes = await pedir('ler', { caminho: efeito.caminho });
  } catch (erro) {
    return avisar('O arquivo não pôde ser lido: ' + erro.message);
  }
  const fim = efeito.nome.split('.').pop().toLowerCase();
  let tipo = TIPOS[fim] || 'application/octet-stream';
  if (tipo === 'video/webm' && /^grava/i.test(efeito.nome)) tipo = 'audio/webm';
  const arquivo = new File([bytes], efeito.nome, { type: tipo });
  const endereco = URL.createObjectURL(arquivo);
  const visor = el('div', 'visor');
  const fechar = () => { visor.remove(); URL.revokeObjectURL(endereco); };
  const cabeca = el('header');
  cabeca.append(el('div', '', efeito.nome), botao('✕', 'redondo', fechar));
  const meio = el('div', 'meio');
  if (efeito.tipo === 'ver' && tipo.startsWith('image/')) { const imagem = el('img'); imagem.src = endereco; meio.append(imagem); }
  else if (efeito.tipo === 'ver' && tipo.startsWith('audio/')) { const som = el('audio'); som.controls = true; som.src = endereco; meio.append(som); }
  else if (efeito.tipo === 'ver' && tipo.startsWith('video/')) { const filme = el('video'); filme.controls = true; filme.src = endereco; meio.append(filme); }
  else if (efeito.tipo === 'ver' && tipo.startsWith('text/')) meio.append(el('pre', '', await arquivo.text()));
  else meio.append(el('p', 'texto cor-apagado', efeito.tipo === 'ver' ? 'Este tipo de arquivo abre-se com outro aplicativo do aparelho.'
    : 'O arquivo está pronto. Mande-o para o outro aparelho, ou guarde-o neste.'));
  const fileira = el('div', 'fileira');
  if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    fileira.append(botao('Compartilhar…', 'principal', () => navigator.share({ files: [arquivo], title: efeito.nome }).catch(() => {})));
  }
  const baixar = el('a', 'botao secundario', 'Baixar');
  baixar.href = endereco;
  baixar.download = efeito.nome;
  fileira.append(baixar);
  visor.append(cabeca, meio, fileira);
  document.body.append(visor);
}

// ---------- as teclas do MathCad no teclado do celular (as mesmas regras de `Rascunho`, em formulas.py) ----------

const ABRE = { '/': '/{', '^': '^{', '\\': '√{' };
const OPERADORES = '/^√';
const DESENHADAS = { integral: 'integral(;;;)', soma: 'soma(;;;)', produto: 'produto(;;;)', derivada: 'derivada(;)', limite: 'limite(;;)' };
const TECLAS_DOS_SIMBOLOS = { '&': 'integral', $: 'soma', '#': 'produto', '?': 'derivada' };
const GREGAS = Object.fromEntries([...'abgdezhqiklmnxoprstufcyw'].map((letra, k) => [letra, 'αβγδεζηθικλμνξοπρστυφχψω'[k]])
  .concat([...'GDQLXPSUFYW'].map((letra, k) => [letra, 'ΓΔΘΛΞΠΣΥΦΨΩ'[k]])));
const ESPECIAIS = '/^\\:=→;[]}>&$#? \n';

function par(t, abre) {
  const fecha = { '{': '}', '(': ')' }[t[abre]];
  let fundo = 0;
  for (let lugar = abre; lugar < t.length; lugar += 1) {
    fundo += (t[lugar] === t[abre]) - (t[lugar] === fecha);
    if (!fundo) return lugar;
  }
  return t.length;
}

function abertura(t, fecha) {
  const abre = { '}': '{', ')': '(' }[t[fecha]];
  let fundo = 0;
  for (let lugar = fecha; lugar >= 0; lugar -= 1) {
    fundo += (t[lugar] === t[fecha]) - (t[lugar] === abre);
    if (!fundo) return lugar;
  }
  return null;
}

function lugarAberto(t, c) {
  let fundo = 0;
  for (let lugar = c - 1; lugar >= 0; lugar -= 1) {
    if (t[lugar] === '\n') return null;
    fundo += (t[lugar] === '}') - (t[lugar] === '{');
    if (fundo < 0) return lugar;
  }
  return null;
}

function simboloAberto(t, c) {
  let fundo = 0;
  for (let lugar = c - 1; lugar >= 0; lugar -= 1) {
    if (t[lugar] === '\n') return null;
    fundo += (t[lugar] === ')') - (t[lugar] === '(');
    if (fundo < 0) {
      if (Object.keys(DESENHADAS).some((nome) => t.slice(0, lugar).endsWith(nome))) return lugar;
      fundo = 0;
    }
  }
  return null;
}

const linhaDe = (t, c) => [(c ? t.lastIndexOf('\n', c - 1) : -1) + 1, (t + '\n').indexOf('\n', c)];

function celulaNoMeio(antes) {
  // A1:A3, a faixa da planilha: depois de uma célula que não começa a linha, os dois-pontos não são a definição
  const achado = /[A-Za-z]{1,2}[1-9]\d*$/.exec(antes);
  if (!achado) return false;
  for (let comeco = achado.index; comeco < antes.length; comeco += 1) {      // a célula pode começar na segunda letra
    const frente = antes.slice(0, comeco);
    if (/^[A-Za-z]{1,2}[1-9]\d*$/.test(antes.slice(comeco)) && /\S/.test(frente) && !/[\p{L}\p{N}_.']$/u.test(frente)) return true;
  }
  return false;
}

function simbolo(t, c, nome, semLimites) {
  const escrito = nome === 'integral' && semLimites ? 'integral(;)' : DESENHADAS[nome];
  return [t.slice(0, c) + escrito + t.slice(c), c + nome.length + 1];
}

function escrever(t, c, tecla) {
  const por = (escrito, dentro = 0) => [t.slice(0, c) + escrito + t.slice(c), c + escrito.length - dentro];
  if (tecla in ABRE) {
    if (tecla === '/' && t.slice(0, c).endsWith(')')) {            // o que está entre parênteses é o numerador
      const abre = abertura(t, c - 1);
      if (abre !== null && !(abre && (/[\p{L}\p{N}]/u.test(t[abre - 1]) || t[abre - 1] === '}'))) {
        t = t.slice(0, abre) + '{' + t.slice(abre + 1, c - 1) + '}' + t.slice(c);
      }
    }
    return por(ABRE[tecla] + '}', 1);
  }
  if (tecla === ' ' && lugarAberto(t, c) !== null) return [t, Math.min(par(t, lugarAberto(t, c)) + 1, t.length)];
  if (tecla === '\n') {                                            // o Enter não parte a fração, o expoente nem a raiz
    if (lugarAberto(t, c) !== null) c = linhaDe(t, c)[1];
    return por('\n');
  }
  if (tecla === ':' && celulaNoMeio(t.slice(linhaDe(t, c)[0], c))) return por(':');
  if (tecla === '=' && t.slice(0, c).endsWith(':=')) return [t, c];   // quem digita := inteiro não ganha outro igual
  if (':=→'.includes(tecla)) {                                     // o igual, a definição e a seta valem para a equação inteira
    for (;;) {
      const abre = Math.max(lugarAberto(t, c) ?? -1, simboloAberto(t, c) ?? -1);
      if (abre < 0) break;
      c = Math.min(par(t, abre) + 1, t.length);
    }
    return por(tecla === ':' ? ':=' : tecla);
  }
  if (tecla in TECLAS_DOS_SIMBOLOS) return simbolo(t, c, TECLAS_DOS_SIMBOLOS[tecla]);
  if (';]}'.includes(tecla) && t[c] === tecla) return [t, c + 1];   // o lugar seguinte já está aberto
  if (tecla === '[') return por('[]', 1);
  if (tecla === '>' && t.slice(0, c).endsWith('-')) return escrever(t.slice(0, c - 1) + t.slice(c), c - 1, '→');
  return por(tecla);
}

function apagar(t, c) {
  // apagar para trás: no começo de um lugar aberto, desfaz a fração, o expoente ou a raiz e deixa o que havia dentro;
  // logo depois de um lugar, entra nele
  if (!c) return [t, c];
  const antes = t[c - 1];
  if (antes === '}') return [t, c - 1];
  const desenhado = antes === '(' && Object.keys(DESENHADAS).find((nome) => t.slice(0, c).endsWith(nome + '('));
  if (desenhado) {
    const abre = c - 1, fecha = par(t, abre);
    const pedacos = [''];
    let fundo = 0;
    for (const letra of t.slice(abre + 1, fecha)) {
      fundo += '({['.includes(letra) - ')}]'.includes(letra);
      if (letra === ';' && !fundo) pedacos.push('');
      else pedacos[pedacos.length - 1] += letra;
    }
    const dentro = pedacos.filter((pedaco) => pedaco.trim()).join(' ');
    return [t.slice(0, abre - desenhado.length) + dentro + t.slice(fecha + 1), abre - desenhado.length];
  }
  if (antes === '{') {
    const abre = c - 1, fecha = par(t, abre);
    const comeco = abre && OPERADORES.includes(t[abre - 1]) ? abre - 1 : abre;
    const operador = t[comeco];
    t = t.slice(0, comeco) + t.slice(abre + 1, fecha) + t.slice(fecha + 1);
    if (comeco < abre && operador === '/' && comeco && t[comeco - 1] === '}') {   // o numerador volta aos parênteses
      const abriu = abertura(t, comeco - 1);
      if (abriu !== null && !(abriu && OPERADORES.includes(t[abriu - 1]))) {
        t = t.slice(0, abriu) + '(' + t.slice(abriu + 1, comeco - 1) + ')' + t.slice(comeco);
      }
    }
    return [t, comeco];
  }
  const tamanho = t.slice(0, c).endsWith(':=') ? 2 : 1;
  return [t.slice(0, c - tamanho) + t.slice(c), c - tamanho];
}

const BOTOES_DA_EQUACAO = [
  ['√', (t, c) => escrever(t, c, '\\'), 'a raiz'], ['a/b', (t, c) => escrever(t, c, '/'), 'a fração'],
  ['xʸ', (t, c) => escrever(t, c, '^'), 'o expoente'],
  ['x₁', (t, c) => (/\p{L}[\p{L}\p{N}_']*$/u.test(t.slice(0, c)) ? [t.slice(0, c) + '.' + t.slice(c), c + 1] : [t, c]), 'o índice'],
  [':=', (t, c) => escrever(t, c, ':'), 'a definição'], ['=', (t, c) => escrever(t, c, '='), 'calcular'],
  ['→', (t, c) => escrever(t, c, '→'), 'o resultado em símbolos'],
  ['α', (t, c) => (GREGAS[t[c - 1]] ? [t.slice(0, c - 1) + GREGAS[t[c - 1]] + t.slice(c), c] : [t, c]), 'a letra antes do cursor vira a grega'],
  ['( )', (t, c) => [t.slice(0, c) + '()' + t.slice(c), c + 1], 'os parênteses'], [';', (t, c) => escrever(t, c, ';'), 'o lugar seguinte'],
  ['sai', (t, c) => escrever(t, c, ' '), 'sai do lugar aberto'],
  ['∫', (t, c) => simbolo(t, c, 'integral', true), 'a integral'], ['∫ₐᵇ', (t, c) => simbolo(t, c, 'integral'), 'a integral com limites'],
  ['d/dx', (t, c) => simbolo(t, c, 'derivada'), 'a derivada'], ['Σ', (t, c) => simbolo(t, c, 'soma'), 'o somatório'],
  ['Π', (t, c) => simbolo(t, c, 'produto'), 'o produtório'], ['lim', (t, c) => simbolo(t, c, 'limite'), 'o limite'],
  ['[ ]', (t, c) => [t.slice(0, c) + '[;|;]' + t.slice(c), c + 1], 'a matriz de duas linhas e duas colunas'],
  ['|', (t, c) => [t.slice(0, c) + '|' + t.slice(c), c + 1], 'outra linha da matriz'],
  ['°', (t, c) => [t.slice(0, c) + '°' + t.slice(c), c + 1], 'o grau'], ['·', (t, c) => [t.slice(0, c) + '*' + t.slice(c), c + 1], 'vezes'],
];

function parteDeEquacao(texto, aoMudar) {
  // Uma parte de equação: a caixa em que se escreve (uma equação por linha), os botões do que o teclado esconde e,
  // embaixo, a equação como no papel, com a conta.
  const no = el('div', 'parte de-equacao');
  const area = el('textarea', 'escrita');
  area.rows = 1;
  area.value = texto;
  area.spellcheck = false;
  area.autocapitalize = 'off';
  area.setAttribute('autocorrect', 'off');
  area.setAttribute('autocomplete', 'off');
  area.placeholder = 'a equação: x:2  ·  y:x^2 +1=';
  const barra = el('div', 'teclas');
  const desenho = el('div', 'lido previa');
  let antes = texto;

  // (do pesquisador, 27/12/2026: «quando se escreve D= não autocompleta com o valor e a unidade») Depois do sinal de
  // igual a caixa mostra o resultado, «D= 0,1 m», e a unidade troca-se ali mesmo, como texto: «D= 0,1 cm» vira «D= 10 cm».
  // O que se guarda é o de sempre, sem o número: «D=», ou «D em cm=» quando a unidade foi trocada.
  let sabido = [];                             // de cada linha, o resultado que a conta deu: a unidade e se foi pedida
  const NUMERO = /^\s*[-−+]?[\d.,]+(?:[eE][-+]?\d+)?\s*/;
  const igualada = (parte) => [['(', ')'], ['{', '}'], ['[', ']']].every(([abre, fecha]) => parte.split(abre).length === parte.split(fecha).length);

  function partir(linha) {
    // a conta, o sinal de igual que calcula e o que vem depois dele (o resultado); null se a linha não calcula
    const igual = linha.lastIndexOf('=');
    const zona = linha.slice(igual + 1);
    if (igual < 1 || ':<>!'.includes(linha[igual - 1]) || /[;→|=]/.test(zona) || !igualada(zona)) return null;
    let conta = linha.slice(0, igual).trim(), pedida = '';
    if (!conta || !igualada(conta)) return null;
    const em = /^(.*?)\s+em\s+(\S.*)$/.exec(conta);
    if (em) { conta = em[1].trim(); pedida = em[2].trim(); }
    return { igual, conta, pedida, zona, escrita: zona.replace(NUMERO, '').trim() };
  }

  function guardada(linha, qual) {
    const parte = partir(linha);
    if (!parte) return linha;
    // a unidade que está escrita é a que a conta deu a esta linha (ou a esta conta, se as linhas mudaram de lugar)?
    const dada = [sabido[qual], ...sabido].find((antes) => antes && antes.unidade === parte.escrita
      && (antes === sabido[qual] || antes.conta === parte.conta));
    let unidade = parte.escrita;
    if (!parte.zona.trim()) unidade = parte.pedida;            // nada depois do igual
    else if (dada && !dada.pedida) unidade = '';               // é a que a conta deu, não foi pedida
    return parte.conta + (unidade ? ` em ${unidade}=` : '=');
  }

  const guardado = () => area.value.split('\n').map(guardada).join('\n');
  const lugarDoCursor = () => {
    const ate = area.value.slice(0, area.selectionStart);
    return [ate.split('\n').length - 1, ate.length - ate.lastIndexOf('\n') - 1];
  };
  const naZona = () => {
    const [qual, coluna] = lugarDoCursor();
    const parte = partir(area.value.split('\n')[qual]);
    return !!parte && coluna > parte.igual;
  };
  let enviado = null;

  function osResultados(resultados) {
    if (!resultados || guardado() !== enviado) return;         // escreveu-se mais depois do pedido: vale o próximo
    const linhas = area.value.split('\n');
    const focado = document.activeElement === area;
    const [daqui, coluna] = lugarDoCursor();
    let novaColuna = coluna;
    sabido = resultados.slice();
    resultados.forEach((resultado, qual) => {
      const parte = resultado && linhas[qual] !== undefined ? partir(linhas[qual]) : null;
      if (!parte || parte.conta !== resultado.conta) return;
      const mexendo = focado && qual === daqui && coluna > parte.igual && parte.zona.trim() && parte.escrita !== resultado.unidade;
      if (mexendo) return;                                     // está trocando a unidade: não se escreve por cima
      const nova = (parte.pedida ? parte.conta + '=' : linhas[qual].slice(0, parte.igual + 1)) + ' ' + `${resultado.valor} ${resultado.unidade}`.trim();
      if (qual === daqui) {
        novaColuna = coluna > parte.igual ? Math.max(nova.lastIndexOf('=') + 1, nova.length - (linhas[qual].length - coluna))
          : Math.min(coluna, nova.lastIndexOf('='));
      }
      linhas[qual] = nova;
    });
    const novo = linhas.join('\n');
    if (novo === area.value) return;
    area.value = antes = novo;
    if (focado) {
      const lugar = linhas.slice(0, daqui).join('\n').length + (daqui ? 1 : 0) + Math.min(novaColuna, linhas[daqui].length);
      area.setSelectionRange(lugar, lugar);
    }
    crescer(area);
  }

  const por = ([novo, cursor]) => {
    area.value = novo;
    area.setSelectionRange(cursor, cursor);
    antes = novo;
    crescer(area);
  };
  area.addEventListener('input', () => {
    const agora = area.value, p = area.selectionStart;
    if (naZona() && !(agora[p - 1] === '\n' && agora.length === antes.length + 1)) {
      // na unidade do resultado escreve-se como texto: as teclas do MathCad não valem ali
    } else if (agora.length === antes.length + 1 && p && agora.slice(0, p - 1) === antes.slice(0, p - 1) && agora.slice(p) === antes.slice(p - 1)) {
      if (ESPECIAIS.includes(agora[p - 1])) por(escrever(antes, p - 1, agora[p - 1]));      // uma tecla do MathCad
    } else if (agora.length === antes.length - 1 && agora.slice(0, p) === antes.slice(0, p) && agora.slice(p) === antes.slice(p + 1)) {
      por(apagar(antes, p + 1));                                   // apagar para trás, como no MathCad
    }
    antes = area.value;
    crescer(area);
    aoMudar();
  });
  for (const [nome, fazer, dica] of BOTOES_DA_EQUACAO) {
    const tecla = el('button', 'tecla', nome);
    tecla.type = 'button';
    tecla.title = dica;
    tecla.addEventListener('pointerdown', (evento) => evento.preventDefault());   // o teclado não fecha
    tecla.addEventListener('click', () => {
      area.focus();
      por(fazer(area.value, area.selectionStart));
      aoMudar();
    });
    barra.append(tecla);
  }
  area.addEventListener('blur', aoMudar);                       // ao sair, a unidade que ficou pela metade volta à que vale
  no.append(area, barra, desenho);
  return {
    no,
    area,
    aoMudar,
    ler() { enviado = guardado(); return { tipo: 'equacao', texto: enviado }; },
    previa(mostra) {
      desenho.innerHTML = mostra ? mostra.html : '';
      if (mostra) osResultados(mostra.linhas);
    },
  };
}

// ---------- a planilha que se escreve ----------

function parteDePlanilha(texto, simbolica, aoMudar) {
  const no = el('div', 'parte de-planilha');
  const rola = el('div', 'rola');
  const barra = el('div', 'fileira miudos');
  let celulas = (texto || '').split('\n').map((linha) => linha.split('\t'));
  let valores = null, simbolos = [], em = [0, 0], entradas = [];
  const nomeDaColuna = (qual) => (qual >= 26 ? String.fromCharCode(64 + Math.floor(qual / 26)) : '') + String.fromCharCode(65 + (qual % 26));

  function acertar(linhas = 3, colunas = 3) {
    colunas = Math.max(colunas, ...celulas.map((linha) => linha.length));
    while (celulas.length < linhas) celulas.push([]);
    for (const linha of celulas) while (linha.length < colunas) linha.push('');
  }

  function pintar(l, c) {
    const entrada = entradas[l][c];
    const valor = valores && valores[l] && valores[l][c];
    if (document.activeElement !== entrada) entrada.value = valor ? valor[0] : celulas[l][c];
    entrada.classList.toggle('errado', !!(valor && valor[1]));
    entrada.classList.toggle('simbolo', simbolos.some(([sl, sc]) => sl === l && sc === c));
  }

  function montarGrade(focar) {
    acertar();
    const tabela = el('table', 'planilha');
    const cabeca = el('tr');
    cabeca.append(el('th'));
    celulas[0].forEach((_c, qual) => cabeca.append(el('th', '', nomeDaColuna(qual))));
    tabela.append(cabeca);
    entradas = celulas.map((linha, l) => {
      const fila = el('tr');
      fila.append(el('th', '', String(l + 1)));
      const dela = linha.map((_escrito, c) => {
        const entrada = el('input');
        entrada.type = 'text';
        entrada.spellcheck = false;
        entrada.autocapitalize = 'off';
        entrada.setAttribute('autocorrect', 'off');
        entrada.enterKeyHint = 'next';
        entrada.addEventListener('focus', () => { em = [l, c]; entrada.value = celulas[l][c]; });
        entrada.addEventListener('blur', () => pintar(l, c));
        entrada.addEventListener('input', () => { celulas[l][c] = entrada.value.replace(/[\t\n]/g, ' '); aoMudar(); });
        entrada.addEventListener('keydown', (evento) => {
          if (evento.key !== 'Enter') return;
          evento.preventDefault();
          if (l + 1 === celulas.length) { celulas.push(celulas[0].map(() => '')); montarGrade([l + 1, c]); aoMudar(); }
          else entradas[l + 1][c].focus();
        });
        entrada.addEventListener('paste', (evento) => {              // o que veio do Excel enche as células a partir desta
          const colado = (evento.clipboardData || window.clipboardData).getData('text');
          if (!/[\t\n]/.test(colado.replace(/\r?\n$/, ''))) return;
          evento.preventDefault();
          colado.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((linhaColada, dl) => {
            linhaColada.split('\t').forEach((valor, dc) => {
              acertar(l + dl + 1, c + dc + 1);
              celulas[l + dl][c + dc] = valor;
            });
          });
          montarGrade([l, c]);
          aoMudar();
        });
        const celula = el('td');
        celula.append(entrada);
        fila.append(celula);
        return entrada;
      });
      tabela.append(fila);
      return dela;
    });
    rola.replaceChildren(tabela);
    celulas.forEach((linha, l) => linha.forEach((_e, c) => pintar(l, c)));
    if (focar && entradas[focar[0]] && entradas[focar[0]][focar[1]]) entradas[focar[0]][focar[1]].focus();
  }

  const mudar = (fazer) => () => { fazer(); montarGrade(); aoMudar(); };
  const opcao = botao('', 'secundario', () => { simbolica = !simbolica; nomearAOpcao(); aoMudar(); });
  const nomearAOpcao = () => { opcao.textContent = 'modelagem simbólica: ' + (simbolica ? 'sim' : 'não'); opcao.classList.toggle('ligada', simbolica); };
  nomearAOpcao();
  barra.append(
    botao('+ linha', 'secundario', mudar(() => celulas.splice(em[0] + 1, 0, celulas[0].map(() => '')))),
    botao('+ coluna', 'secundario', mudar(() => celulas.forEach((linha) => linha.splice(em[1] + 1, 0, '')))),
    botao('− linha', 'secundario', mudar(() => { if (celulas.length > 1) celulas.splice(Math.min(em[0], celulas.length - 1), 1); })),
    botao('− coluna', 'secundario', mudar(() => { if (celulas[0].length > 1) celulas.forEach((linha) => linha.splice(Math.min(em[1], linha.length - 1), 1)); })),
    opcao,
  );
  no.append(rola, barra);
  montarGrade();
  return {
    no,
    aoMudar,
    ler: () => ({ tipo: 'planilha', texto: celulas.map((linha) => linha.join('\t')).join('\n'), ...(simbolica ? { simbolica: true } : {}) }),
    previa(mostra) {
      if (!mostra || !mostra.valores) return;
      valores = mostra.valores;
      simbolos = mostra.simbolos;
      if (mostra.celulas.length > celulas.length || mostra.celulas[0].length > celulas[0].length) {   // a conta de matriz despejou
        const ativo = entradas.flat().indexOf(document.activeElement);
        acertar(mostra.celulas.length, mostra.celulas[0].length);
        montarGrade(ativo >= 0 ? em : null);
      } else celulas.forEach((linha, l) => linha.forEach((_e, c) => pintar(l, c)));
    },
  };
}

// ---------- o campo da descrição: texto, equações e planilhas ----------

function campoDaDescricao(peca) {
  const no = el('div', 'documento');
  no.dataset.chave = peca.chave;
  const pilha = el('div', 'pilha');
  let partes = [], foco = null, vez = 0;

  const ler = () => partes.map((parte) => parte.ler());
  const pedirPrevia = esperar(async () => {
    const minhaVez = (vez += 1), blocos = ler();
    if (!blocos.some((bloco) => bloco.tipo !== 'texto')) return;
    try {
      const mostra = JSON.parse(await pedir('previa', { blocos }));
      if (minhaVez === vez && mostra.length === partes.length) partes.forEach((parte, qual) => parte.previa && parte.previa(mostra[qual]));
    } catch (_erro) { /* a conta que falha não impede de escrever */ }
  }, 350);

  function parteDeTexto(texto) {
    const caixa = el('div', 'parte de-texto');
    const area = el('textarea');
    area.rows = 2;
    area.value = texto;
    area.placeholder = 'o texto';
    area.addEventListener('input', () => crescer(area));
    caixa.append(area);
    return { no: caixa, area, ler: () => ({ tipo: 'texto', texto: area.value }) };
  }

  function fazer(bloco) {
    const parte = bloco.tipo === 'equacao' ? parteDeEquacao(bloco.texto, pedirPrevia)
      : bloco.tipo === 'planilha' ? parteDePlanilha(bloco.texto, !!bloco.simbolica, pedirPrevia) : parteDeTexto(bloco.texto);
    parte.tipo = bloco.tipo;
    parte.no.addEventListener('focusin', () => { foco = parte; });
    const tirar = el('button', 'tira', '×');
    tirar.type = 'button';
    tirar.title = 'tirar esta parte';
    tirar.addEventListener('click', () => {
      partes = partes.filter((outra) => outra !== parte);
      if (!partes.length) partes = [fazer({ tipo: 'texto', texto: '' })];
      arrumar();
      pedirPrevia();
    });
    parte.no.append(tirar);
    return parte;
  }

  function arrumar() {
    pilha.replaceChildren(...partes.map((parte) => parte.no));
    const umSoDeTexto = partes.length === 1 && partes[0].tipo === 'texto';
    no.classList.toggle('so-texto', umSoDeTexto);
    for (const parte of partes) if (parte.tipo === 'texto') parte.area.rows = umSoDeTexto ? peca.linhas : 2;
    for (const area of pilha.querySelectorAll('textarea')) crescer(area);
  }

  function inserir(tipo) {
    const nova = fazer({ tipo, texto: '' });
    const onde = partes.includes(foco) ? partes.indexOf(foco) + 1 : partes.length;
    partes.splice(onde, 0, nova);
    if (tipo !== 'texto' && onde === partes.length - 1) partes.push(fazer({ tipo: 'texto', texto: '' }));   // depois dela, o texto continua
    arrumar();
    (nova.no.querySelector('textarea, input') || nova.no).focus();
    pedirPrevia();
  }

  partes = (peca.blocos.length ? peca.blocos : [{ tipo: 'texto', texto: '' }]).map(fazer);
  const barra = el('div', 'fileira miudos');
  barra.append(botao('+ Texto', 'secundario', () => inserir('texto')), botao('+ Equação', 'secundario', () => inserir('equacao')),
    botao('+ Planilha', 'secundario', () => inserir('planilha')));
  no.append(pilha, barra);
  arrumar();
  pedirPrevia();
  campos.set(peca.chave, ler);
  documentos.set(peca.chave, {
    acrescentar(texto) {                                           // o que a gravação transcreve entra no fim, em texto
      let ultima = partes[partes.length - 1];
      if (ultima.tipo !== 'texto') { ultima = fazer({ tipo: 'texto', texto: '' }); partes.push(ultima); arrumar(); }
      ultima.area.value += (ultima.area.value && !/\s$/.test(ultima.area.value) ? ' ' : '') + texto;
      crescer(ultima.area);
    },
  });
  return no;
}

// ---------- gravar a experiência em áudio, com a transcrição enquanto se fala ----------

let gravando = null;           // a gravação em curso: continua enquanto a tela se redesenha

function gravador(peca) {
  const no = el('div', 'gravador');
  const estado = el('p', 'texto cor-apagado letra-miuda');
  const ouvido = el('p', 'texto cor-apagado ouvido');
  const aperta = botao('● Gravar áudio', 'secundario', () => (gravando ? parar() : comecar()));
  const Escuta = window.SpeechRecognition || window.webkitSpeechRecognition;
  const acrescentar = (dito) => { if (documentos.has(peca.descricao)) documentos.get(peca.descricao).acrescentar(dito); };

  function pintar() {
    aperta.textContent = gravando && !gravando.parou ? '■ Parar a gravação' : '● Gravar áudio';
    aperta.classList.toggle('gravando', !!gravando && !gravando.parou);
    aperta.disabled = !!gravando && gravando.parou;
    if (!gravando) return;
    if (gravando.parou) { estado.textContent = 'Guardando a gravação nos arquivos da experiência…'; ouvido.textContent = ''; return; }
    const segundos = Math.floor((Date.now() - gravando.desde) / 1000);
    estado.textContent = `Gravando: ${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}. `
      + (!Escuta ? 'Este navegador não transcreve; fica só a gravação.'
        : gravando.semEscuta ? 'A transcrição não funcionou neste aparelho; a gravação continua.'
          : gravando.transcreve ? 'O que se ouve entra no fim da descrição.' : 'À espera da fala para transcrever…');
    ouvido.textContent = gravando.provisorio;
  }

  async function comecar() {
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      estado.textContent = 'Este navegador não deixa gravar aqui. A gravação pede o Santware aberto pelo endereço seguro (https) e a permissão do microfone.';
      return;
    }
    let microfone;
    try {
      microfone = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (_erro) {
      estado.textContent = 'O microfone não foi liberado. Permita o microfone para o Santware nas permissões do navegador.';
      return;
    }
    const gravacao = new MediaRecorder(microfone);
    const esta = { gravacao, microfone, desde: Date.now(), pedacos: [], provisorio: '', parou: false, acrescentar, pintar };
    gravando = esta;
    gravacao.addEventListener('dataavailable', (evento) => { if (evento.data.size) esta.pedacos.push(evento.data); });
    esta.fimDaEscuta = new Promise((acabou) => { esta.acabouAEscuta = acabou; });
    if (Escuta) {
      const escuta = new Escuta();
      escuta.lang = 'pt-BR';
      escuta.continuous = true;
      escuta.interimResults = true;
      escuta.onresult = (evento) => {
        esta.provisorio = '';
        for (let qual = evento.resultIndex; qual < evento.results.length; qual += 1) {
          const dito = evento.results[qual][0].transcript.trim();
          if (!evento.results[qual].isFinal) esta.provisorio += dito + ' ';
          else if (dito) esta.acrescentar(dito);
        }
        esta.transcreve = true;
        esta.pintar();
      };
      escuta.onerror = (evento) => { if (evento.error !== 'no-speech' && evento.error !== 'aborted') esta.semEscuta = evento.error; };
      escuta.onend = () => {                                     // o navegador para de ouvir no silêncio: recomeça
        if (!esta.parou && !esta.semEscuta) { try { escuta.start(); return; } catch (_e) { /* não recomeçou */ } }
        esta.acabouAEscuta();
      };
      try { escuta.start(); esta.escuta = escuta; } catch (_erro) { esta.semEscuta = 'não começou'; esta.acabouAEscuta(); }
    } else esta.acabouAEscuta();

    gravacao.addEventListener('stop', async () => {
      microfone.getTracks().forEach((faixa) => faixa.stop());
      await Promise.race([esta.fimDaEscuta, new Promise((passou) => setTimeout(passou, 2500))]);   // a última frase ainda chega
      if (esta.provisorio.trim() && !esta.semEscuta) esta.acrescentar(esta.provisorio.trim());
      gravando = null;
      if (esta.largada) return;
      const tipo = gravacao.mimeType || 'audio/webm';
      const fim = tipo.includes('mp4') ? 'm4a' : tipo.includes('ogg') ? 'ogg' : 'webm';
      const agora = new Date(esta.desde), dois = (n) => String(n).padStart(2, '0');
      const nome = `gravação ${dois(agora.getDate())}-${dois(agora.getMonth() + 1)}-${agora.getFullYear()} ${dois(agora.getHours())}h${dois(agora.getMinutes())}min${dois(agora.getSeconds())}.${fim}`;
      const bytes = await new Blob(esta.pedacos, { type: tipo }).arrayBuffer();
      if (!bytes.byteLength) { esta.pintar(); return dizer({ texto: 'Nada foi gravado.', cor: 'ambar' }); }
      agir([...peca.acao, [await guardarNoMotor(nome, bytes)]]);
    });
    gravacao.start(1000);
    esta.relogio = setInterval(() => esta.pintar(), 500);
    pintar();
  }

  function parar() {
    clearInterval(gravando.relogio);
    gravando.parou = true;
    if (gravando.escuta) { try { gravando.escuta.stop(); } catch (_e) { /* já parou */ } }
    pintar();
    gravando.gravacao.stop();
  }

  if (gravando) { gravando.acrescentar = acrescentar; gravando.pintar = pintar; gravando.aVista = true; }   // a tela se redesenhou
  pintar();
  no.append(aperta, estado, ouvido);
  return no;
}

function largarAGravacao() {
  // saiu-se do cadastro com a gravação em curso: ela para, e não se guarda
  clearInterval(gravando.relogio);
  gravando.parou = gravando.largada = true;
  if (gravando.escuta) { try { gravando.escuta.stop(); } catch (_e) { /* já parou */ } }
  gravando.gravacao.stop();
  avisar('A gravação parou porque se saiu do cadastro, e não foi guardada.');
}

// ---------- transcrever os áudios gravados (o modelo que ouve roda no aparelho: `ouvido.js`) ----------

const TRECHO = 30 * 16000;      // o modelo ouve até 30 segundos de cada vez
let ouvido = null, ouvindo = null, trechosPedidos = 0;
const trechosEsperados = new Map();

function oOuvido() {
  if (!ouvido) {
    ouvido = new Worker('ouvido.js', { type: 'module' });
    const falhou = (erro) => {
      for (const espera of trechosEsperados.values()) espera.falhou(new Error(erro));
      trechosEsperados.clear();
      ouvido = null;
    };
    ouvido.onmessage = ({ data }) => {
      if ('aviso' in data) { if (ouvindo) ouvindo.dizer(data.aviso); return; }
      const espera = trechosEsperados.get(data.numero);
      trechosEsperados.delete(data.numero);
      if (!espera) return;
      if (data.erro) espera.falhou(new Error(data.erro));
      else espera.feito(data.texto);
    };
    ouvido.onerror = (erro) => falhou(erro.message || 'a peça que transcreve não abriu');
  }
  return ouvido;
}

function ouvirOTrecho(som) {
  return new Promise((feito, falhou) => {
    trechosPedidos += 1;
    trechosEsperados.set(trechosPedidos, { feito, falhou });
    oOuvido().postMessage({ numero: trechosPedidos, som }, [som.buffer]);
  });
}

async function oSomDoArquivo(bytes) {
  // o som do arquivo, num canal só, a 16 mil amostras por segundo
  const Contexto = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const decodificar = (contexto) => new Promise((feito, falhou) => {
    const promessa = contexto.decodeAudioData(bytes.slice(0), feito, falhou);
    if (promessa && promessa.catch) promessa.catch(falhou);
  });
  let lido;
  try {
    lido = await decodificar(new Contexto(1, 1, 16000));
  } catch (_erro) {                                           // o navegador que não abre o contexto a 16 mil
    lido = await decodificar(new Contexto(1, 1, 44100));
  }
  const canais = [];
  for (let qual = 0; qual < lido.numberOfChannels; qual += 1) canais.push(lido.getChannelData(qual));
  const passo = lido.sampleRate / 16000, som = new Float32Array(Math.floor(lido.length / passo));
  for (let lugar = 0; lugar < som.length; lugar += 1) {         // a média dos canais e das amostras de cada passo
    const de = Math.floor(lugar * passo), ate = Math.max(de + 1, Math.floor((lugar + 1) * passo));
    let soma = 0;
    for (const canal of canais) for (let amostra = de; amostra < ate; amostra += 1) soma += canal[amostra];
    som[lugar] = soma / (canais.length * (ate - de));
  }
  return som;
}

function osTrechos(som) {
  // corta em trechos de até 30 segundos, no ponto mais calado dos últimos 5, para não partir uma palavra
  const cortes = [0];
  while (som.length - cortes[cortes.length - 1] > TRECHO) {
    const comeco = cortes[cortes.length - 1];
    let melhor = comeco + TRECHO, menor = Infinity;
    for (let lugar = comeco + TRECHO - 5 * 16000; lugar + 3200 <= comeco + TRECHO; lugar += 1600) {
      let forca = 0;
      for (let amostra = lugar; amostra < lugar + 3200; amostra += 1) forca += som[amostra] * som[amostra];
      if (forca < menor) { menor = forca; melhor = lugar + 1600; }
    }
    cortes.push(melhor);
  }
  return cortes.map((corte, qual) => som.slice(corte, cortes[qual + 1] ?? som.length));
}

async function transcrever(pedido) {
  if (ouvindo) return dizer({ texto: 'Já há uma transcrição em andamento; espere ela acabar, ou pare-a.', cor: 'ambar' });
  const faixa = el('div', 'ouvindo');
  const fala = el('span', '', `Transcrevendo «${pedido.nome}»…`);
  const esta = ouvindo = { parar: false, dizer(texto) { fala.textContent = texto; } };
  faixa.append(fala, botao('Parar', 'secundario', () => { esta.parar = true; fala.textContent = 'Parando no fim deste trecho…'; }));
  document.body.append(faixa);
  const acabar = (texto, cor) => { faixa.remove(); ouvindo = null; dizer({ texto, cor }); };
  try {
    if (pedido.antes) await agir(pedido.antes);                 // abre o campo em que o texto entra
    esta.dizer(`Lendo o som de «${pedido.nome}»…`);
    let som;
    try {
      som = await oSomDoArquivo(await pedir('ler', { caminho: pedido.caminho }));
    } catch (_erro) {
      return acabar(`Este navegador não consegue ler o som de «${pedido.nome}».`, 'ambar');
    }
    const trechos = osTrechos(som);
    let ouvidos = 0;
    for (const [qual, trecho] of trechos.entries()) {
      if (esta.parar) break;
      esta.dizer(`Transcrevendo «${pedido.nome}»: trecho ${qual + 1} de ${trechos.length}. Pode continuar usando o Santware.`);
      const texto = await ouvirOTrecho(trecho);
      if (!texto || /^[\[(].*[\])]$/.test(texto)) continue;     // [música], (silêncio): não é fala
      const campo = documentos.get(pedido.chave);
      if (!campo) return acabar('A transcrição parou: o campo da descrição não está mais à vista.', 'ambar');
      campo.acrescentar(texto);
      ouvidos += 1;
    }
    acabar(ouvidos ? `Transcrito: o que se ouve em «${pedido.nome}» entrou no fim da descrição. Confira, corrija e guarde.`
      : `Não se ouviu fala em «${pedido.nome}».`, ouvidos ? 'verde' : 'ambar');
  } catch (erro) {
    acabar('A transcrição não pôde ser feita: ' + erro.message, 'ambar');
  }
}

// ---------- a sincronização com o computador, pelo Google Drive (do pesquisador, 27/12/2026: «Automático pelo Google
// Drive, guardando as duas») ----------
// A página só leva e traz o arquivo comum (`Santware (sincronização)/santuario.zip`, no Drive da pessoa); quem junta e quem
// empacota é o motor (`sincronizacao.py`). A permissão pedida ao Google é a de ver só os arquivos que o Santware criou.
// O que fica guardado neste aparelho (em `sinc`): o ID do cliente, a ficha de entrada (vale uma hora), a conta, o número do
// arquivo no Drive, a marca do arquivo que já foi juntado (`visto`) e a marca do santuário que já está lá (`enviada`).

const DO_DRIVE = 'https://www.googleapis.com/';
let sincronizando = false, sincronizarDeNovo = false, marcaTentada = null;

const oAberto = () => (tela && tela.santuario_id != null ? tela.santuario_id : null);
const aDoAberto = () => aLigacao(oAberto());

function fichaDe(ligacao) {
  // A ficha que vale para esta ligação: a dela ou, com o mesmo ID do cliente, a de outra (o Google deu-a ao mesmo aplicativo).
  if (!ligacao) return null;
  if (ligacao.ficha && Date.now() < ligacao.vence) return ligacao.ficha;
  for (const outra of [sinc, ...Object.values(sinc.outros || {})]) {
    if (outra !== ligacao && outra.cliente === ligacao.cliente && outra.ficha && Date.now() < outra.vence
      && (!outra.conta || !ligacao.conta || outra.conta === ligacao.conta)) {
      Object.assign(ligacao, { ficha: outra.ficha, vence: outra.vence });
      return ligacao.ficha;
    }
  }
  return null;
}

const oEstadoDaSinc = () => {
  const ligacao = aDoAberto() || {};
  return { ligado: !!ligacao.ligado, conta: ligacao.conta || '', ultima: ligacao.ultima || '', erro: ligacao.erro || '',
    cliente: sinc.cliente || '', endereco: ESTE_ENDERECO, origem: location.origin };
};

function contarAFolha() {
  if (tela && tela.folha && tela.folha.tipo === 'sincronizacao') agir(['estado_da_sincronizacao', oEstadoDaSinc()]);
}

function irAoGoogle(aVista, id = null) {
  // A página do Google abre no lugar desta e volta para cá com a ficha. Sem `aVista`, ela não mostra nada: só renova.
  const ligacao = aLigacao(id);
  sinc.pedido = Math.random().toString(36).slice(2) + Date.now().toString(36);
  sinc.pedidoDe = id;
  guardarASinc();
  const pedido = new URLSearchParams({ client_id: ligacao.cliente, redirect_uri: ESTE_ENDERECO, response_type: 'token',
    scope: 'https://www.googleapis.com/auth/drive.file', state: sinc.pedido, include_granted_scopes: 'true' });
  if (!aVista) pedido.set('prompt', 'none');
  if (ligacao.conta) pedido.set('login_hint', ligacao.conta);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + pedido);
}

async function renovarAFicha(id = null) {
  // Ao abrir, com a ficha vencida e com internet: uma ida e volta ao Google, sem tela, uma vez só por abertura e por cliente.
  const ligacao = aLigacao(id);
  if (!ligacao || !ligacao.ligado || !ligacao.cliente || fichaDe(ligacao) || !navigator.onLine) return;
  if (sessionStorage.getItem('santware-renovou-' + ligacao.cliente)) return;
  sessionStorage.setItem('santware-renovou-' + ligacao.cliente, '1');
  try {
    await fetch(DO_DRIVE + 'drive/v3/about?fields=kind', { signal: AbortSignal.timeout(4000) });
  } catch (_e) {
    return;                                                    // o Google não responde: fica para depois
  }
  irAoGoogle(false, id);
}

async function drive(ligacao, caminho, opcoes = {}) {
  const veio = await fetch(DO_DRIVE + caminho, { ...opcoes, headers: { Authorization: 'Bearer ' + ligacao.ficha, ...(opcoes.headers || {}) } });
  if (veio.status === 401) {
    ligacao.ficha = null;
    throw new Error('a ligação com o Google venceu; toque em «Sincronizar agora»');
  }
  if (!veio.ok && veio.status !== 404) throw new Error('o Google Drive respondeu ' + veio.status);
  return veio;
}

const pedirAoMotor = async (acao) => JSON.parse(await pedir('agir', { acao, campos: escritos() }));

async function oArquivoNoDrive(ligacao, id) {
  // O arquivo comum: o que este aparelho já conhece ou, no santuário principal, o que o Santware já criou nesta conta.
  if (ligacao.arquivo) {
    const veio = await drive(ligacao, `drive/v3/files/${ligacao.arquivo}?fields=id,md5Checksum,trashed`);
    const meta = veio.ok ? await veio.json() : null;
    if (meta && !meta.trashed) return meta;
    if (id != null) throw new Error('o arquivo deste santuário não está mais no Google Drive, ou você não tem mais acesso a ele');
    ligacao.arquivo = null;
  }
  if (id != null) throw new Error('este santuário ainda não foi compartilhado');
  const procura = encodeURIComponent("name='santuario.zip' and trashed=false");
  const achados = (await (await drive(ligacao, `drive/v3/files?q=${procura}&fields=files(id,md5Checksum)&orderBy=createdTime`)).json()).files || [];
  if (!achados.length) return null;
  Object.assign(ligacao, { arquivo: achados[0].id, visto: null });
  return achados[0];
}

const criarNoDriveUm = async (ligacao, corpo) => (await (await drive(ligacao, 'drive/v3/files?fields=id', { method: 'POST',
  headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })).json()).id;

async function aPastaNoDrive(ligacao) {
  // A pasta «Santware (sincronização)»: a do arquivo principal, a que o Santware já criou, ou uma nova.
  if (sinc.arquivo) {
    const veio = await drive(ligacao, `drive/v3/files/${sinc.arquivo}?fields=parents`);
    const pais = veio.ok ? (await veio.json()).parents || [] : [];
    if (pais.length) return pais[0];
  }
  const procura = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and name='Santware (sincronização)' and trashed=false");
  const achadas = (await (await drive(ligacao, `drive/v3/files?q=${procura}&fields=files(id)&orderBy=createdTime`)).json()).files || [];
  return achadas.length ? achadas[0].id : criarNoDriveUm(ligacao, { name: 'Santware (sincronização)', mimeType: 'application/vnd.google-apps.folder' });
}

async function criarNoDrive(ligacao) {
  const pasta = await aPastaNoDrive(ligacao);
  ligacao.arquivo = await criarNoDriveUm(ligacao, { name: 'santuario.zip', mimeType: 'application/zip', parents: [pasta] });
  if (!ligacao.arquivo) throw new Error('o arquivo não pôde ser criado no Drive');
}

async function sincronizar(pedida) {
  const id = oAberto(), ligacao = aLigacao(id);
  if (!ligacao || !ligacao.ligado || !tela || !tela.sincronizacao || tela.sincronizacao.marca === null) return;
  if (sincronizando) { sincronizarDeNovo = true; return; }
  if (!navigator.onLine) {
    if (pedida) { ligacao.erro = 'Sem internet: a sincronização fica para quando houver.'; contarAFolha(); }
    return;
  }
  if (!fichaDe(ligacao)) {
    if (pedida) return perguntar('O Santware vai abrir a página do Google e voltar.\n\nO que estiver escrito e ainda não foi guardado se perde. Continuar?', () => irAoGoogle(true, id));
    ligacao.erro = 'A ligação com o Google Drive venceu. Toque em «Sincronizar agora».';
    guardarASinc();
    return contarAFolha();
  }
  sincronizando = true;
  marcaTentada = tela.sincronizacao.marca;
  let tratada = marcaTentada;                                  // a marca do que esta sincronização de fato viu (a tela pode mudar no meio)
  const oMesmo = () => { if (oAberto() !== id) throw new Error('o santuário aberto mudou; fica para a próxima'); };
  try {
    if (!ligacao.conta) {
      const quem = await drive(ligacao, 'drive/v3/about?fields=user(emailAddress)');
      if (quem.ok) ligacao.conta = ((await quem.json()).user || {}).emailAddress || '';
    }
    const meta = await oArquivoNoDrive(ligacao, id);
    let mandar = !meta;
    if (meta && meta.md5Checksum && meta.md5Checksum !== ligacao.visto) {
      const bytes = await (await drive(ligacao, `drive/v3/files/${meta.id}?alt=media`)).arrayBuffer();
      if (bytes.byteLength) {                                  // o arquivo recém-criado, ainda vazio, não tem o que juntar
        const caminho = await guardarNoMotor('santuario.zip', bytes);
        oMesmo();
        const nova = await pedirAoMotor(['juntar_o_que_veio', caminho, id]);
        const relato = nova.efeito && nova.efeito.relato;
        if (!relato) throw new Error(nova.recado.texto || 'o arquivo do Drive não pôde ser lido agora');
        if (relato.chegaram || relato.sairam || relato.conflitos) mostrar(nova);
        else tela.sincronizacao = nova.sincronizacao;
        tratada = nova.sincronizacao.marca;
        ligacao.visto = meta.md5Checksum;
        mandar = relato.mandar;
        if (!mandar) ligacao.enviada = nova.sincronizacao.marca;
      } else {
        mandar = true;
      }
    }
    if (mandar || tela.sincronizacao.marca !== ligacao.enviada) {
      oMesmo();
      const nova = await pedirAoMotor(['empacotar_para_mandar', id]);
      const pacote = nova.efeito;
      if (!pacote || pacote.tipo !== 'pacote') throw new Error(nova.recado.texto || 'o santuário não pôde ser preparado');
      tela.sincronizacao = nova.sincronizacao;
      tratada = pacote.marca;
      const bytes = await pedir('ler', { caminho: pacote.caminho });
      if (!ligacao.arquivo) await criarNoDrive(ligacao);
      const veio = await drive(ligacao, `upload/drive/v3/files/${ligacao.arquivo}?uploadType=media&fields=id,md5Checksum`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/zip' }, body: bytes });
      if (!veio.ok) {
        if (id == null) ligacao.arquivo = null;
        throw new Error('o arquivo não está mais no Drive; tente de novo');
      }
      Object.assign(ligacao, { visto: (await veio.json()).md5Checksum, enviada: pacote.marca });
    }
    marcaTentada = tratada;
    Object.assign(ligacao, { ultima: 'Última sincronização: ' + new Date().toLocaleString('pt-BR') + '.', erro: '' });
  } catch (erro) {
    ligacao.erro = 'A sincronização não pôde ser feita agora: ' + erro.message + '.';
  } finally {
    sincronizando = false;
    guardarASinc();
    contarAFolha();
    if (sincronizarDeNovo) { sincronizarDeNovo = false; sincronizar(); }
    else if (tela && tela.sincronizacao) depoisDeMudar();       // o que se guardou enquanto esta corria vai na próxima
  }
}

const sincronizarDaquiAPouco = esperar(() => sincronizar(), 4000);

function depoisDeMudar() {
  // Depois de cada tela: se o que há aqui já não é o que está no Drive, sincroniza daqui a pouco (uma tentativa por mudança).
  const ligacao = aDoAberto();
  if (!ligacao || !ligacao.ligado || !tela.sincronizacao || tela.sincronizacao.marca === null) return;
  if (tela.sincronizacao.marca !== ligacao.enviada && tela.sincronizacao.marca !== marcaTentada) sincronizarDaquiAPouco();
}

function pedidoAoDrive(efeito) {
  if (efeito.fazer === 'ligar') {
    sinc.cliente = efeito.cliente;
    guardarASinc();
    perguntar('O Santware vai abrir a página do Google, para você dar a permissão, e voltar.\n\nO que estiver escrito e ainda não foi guardado se perde. Continuar?', () => irAoGoogle(true));
  } else if (efeito.fazer === 'desligar') {
    Object.assign(sinc, { ligado: false, ficha: null, erro: '' });
    guardarASinc();
    contarAFolha();
  } else {
    sincronizar(true);
  }
}

// ---------- o santuário compartilhado (do pesquisador, 28/12/2026: «Cada santuário deve ter um link que pode ser
// compartilhado, daí cada usuário com o link consegue oficiar no santuário criado»; «Pasta compartilhada do Google Drive») ----------
// Quem compartilha: a página cria o arquivo do santuário na pasta da sincronização, no Drive dele, e abre-o a quem tem o
// link. Quem recebe o link: entra no Google com a própria conta e confirma o arquivo no seletor do Google (é isso que dá ao
// Santware a permissão de ler e escrever nesse arquivo, e em nenhum outro); o seletor abre numa página à parte, `seletor.html`.

function compartilhar(efeito) {
  // (do pesquisador, 28/12/2026: «simplesmente aparecer um QRCode e um link») Sem passos e sem pergunta: o arquivo do
  // santuário cria-se no Drive de quem compartilha, abre-se a quem tem o link, e a folha mostra o código e o link.
  if (!sinc.ligado || !sinc.cliente) return dizer({ texto: 'Para ter o link, ligue antes a sincronização com o Google Drive (☰ → «Sincronização com o computador»).', cor: 'ambar' });
  if (!navigator.onLine) return dizer({ texto: 'Sem internet: o link cria-se quando houver.', cor: 'ambar' });
  if (!fichaDe(sinc)) return perguntar('A ligação com o Google venceu. O Santware vai abrir a página do Google e voltar; depois, toque de novo em «Link e código QR».\n\nContinuar?', () => irAoGoogle(true));
  avisar('Criando o link do santuário…');
  (async () => {
    try {
      const ligacao = { cliente: sinc.cliente, chave: '', ficha: sinc.ficha, vence: sinc.vence, conta: sinc.conta || '' };
      const pasta = await aPastaNoDrive(ligacao);
      ligacao.arquivo = await criarNoDriveUm(ligacao, { name: efeito.arquivo, mimeType: 'application/zip', parents: [pasta] });
      if (!ligacao.arquivo) throw new Error('o arquivo não pôde ser criado no Drive');
      const aberto = await drive(ligacao, `drive/v3/files/${ligacao.arquivo}/permissions`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'anyone', role: 'writer' }) });
      if (!aberto.ok) throw new Error('o arquivo não pôde ser aberto a quem tem o link');
      Object.assign(ligacao, { ligado: true, arquivoVisto: true });
      sinc.outros = sinc.outros || {};
      sinc.outros[efeito.id] = ligacao;
      guardarASinc();
      await agir(['santuario_compartilhado', efeito.id, ESTE_ENDERECO, ligacao.arquivo, ligacao.cliente]);
      avisar('');
      sincronizar(true);
    } catch (erro) {
      avisar('');
      dizer({ texto: 'Não foi possível criar o link: ' + erro.message + '.', cor: 'vermelho' });
    }
  })();
}

async function seguirOConvite() {
  // O que falta para entrar no santuário do link, um passo por abertura da página (a ida ao Google e o seletor saem dela).
  const convite = sinc.convite;
  if (!convite) return;
  const largar = (texto, cor) => { delete sinc.convite; guardarASinc(); if (texto) dizer({ texto, cor: cor || 'ambar' }); };
  if (convite.erro) return largar(convite.erro);
  sinc.outros = sinc.outros || {};
  const ja = sinc.outros[convite.i];
  if (ja && ja.ligado && ja.arquivo === convite.f) {            // este aparelho já está nele: é só abrir
    largar();
    return agir(['entrar_por_link', convite.codigo]);
  }
  if (convite.passo === 'novo') {
    return perguntar(`Entrar no santuário «${convite.n}»?\n\nO Santware vai abrir a página do Google, para você entrar com a sua conta, e depois vai pedir que você toque no arquivo do santuário, para confirmar.`, () => {
      sinc.outros[convite.i] = { cliente: convite.c, chave: convite.k || '', arquivo: convite.f };
      convite.passo = 'ficha';
      guardarASinc();
      if (fichaDe(sinc.outros[convite.i])) return seguirOConvite();
      irAoGoogle(true, convite.i);
    }, () => largar());
  }
  const ligacao = sinc.outros[convite.i];
  if (!ligacao) return largar();
  if (convite.passo === 'ficha') {
    if (!fichaDe(ligacao)) { delete sinc.outros[convite.i]; return largar(ligacao.erro || 'A entrada no Google não foi concluída. Abra o link de novo para tentar outra vez.'); }
    try {                                                       // quem já tem acesso (o dono, noutro aparelho) não precisa do seletor
      const veio = await drive(ligacao, `drive/v3/files/${convite.f}?fields=id,trashed`);
      if (veio.ok && !(await veio.json()).trashed) convite.passo = 'escolhido';
    } catch (_e) { /* o seletor dirá */ }
    if (convite.passo !== 'escolhido') {
      convite.passo = 'seletor';
      guardarASinc();
      return location.assign('seletor.html');
    }
  }
  if (convite.passo === 'seletor') { delete sinc.outros[convite.i]; return largar('A confirmação do arquivo não foi concluída. Abra o link de novo para tentar outra vez.'); }
  if (convite.passo === 'desistiu') { delete sinc.outros[convite.i]; return largar(convite.motivo || 'Você não entrou no santuário.'); }
  if (convite.passo === 'escolhido') {
    Object.assign(ligacao, { ligado: true, arquivoVisto: true, visto: null, enviada: null });
    delete sinc.convite;
    guardarASinc();
    await agir(['entrar_por_link', convite.codigo]);
    sincronizar(true);
  }
}

// ---------- o leitor de código QR ----------

// (do pesquisador, 28/12/2026) «Coloque um leitor de QR code para ele adicionar santuários de outros usuários.» A câmera
// do aparelho, por cima da página; o código lido segue o mesmo caminho de quem abre o link. A imagem não sai do aparelho.

async function oLeitorDeCodigos() {
  // O leitor do próprio aparelho, quando há; se não, o jsQR, que vem com o Santware.
  if ('BarcodeDetector' in window) {
    try {
      if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
        const leitor = new BarcodeDetector({ formats: ['qr_code'] });
        return async (quadro) => { const achados = await leitor.detect(quadro).catch(() => []); return achados.length ? achados[0].rawValue : ''; };
      }
    } catch (_e) { /* fica o jsQR */ }
  }
  if (!window.jsQR) {
    await new Promise((feito, falhou) => {
      const peca = document.createElement('script');
      peca.src = 'jsQR.js';
      peca.onload = feito;
      peca.onerror = () => falhou(new Error('o leitor não pôde ser aberto'));
      document.head.append(peca);
    });
  }
  return async (quadro) => {
    const pontos = quadro.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, quadro.width, quadro.height);
    const achado = window.jsQR(pontos.data, pontos.width, pontos.height);
    return achado ? achado.data : '';
  };
}

function oCodigoLido(texto) {
  let codigo = null;
  try { codigo = new URL(texto).searchParams.get('entrar'); } catch (_e) { /* não é um endereço */ }
  const convite = codigo && oConviteDe(codigo);
  if (!convite) return dizer({ texto: 'Este código não é de um santuário do Santware.', cor: 'ambar' });
  sinc.convite = convite;
  guardarASinc();
  seguirOConvite();
}

async function lerOCodigo() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return dizer({ texto: 'Este aparelho não deixa a página usar a câmera.', cor: 'ambar' });
  let fluxo;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch (_e) {
    return dizer({ texto: 'O Santware não pôde usar a câmera. Dê a permissão da câmera e toque de novo em «Ler código QR».', cor: 'ambar' });
  }
  const fundo = el('div', 'leitor');
  const video = el('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.srcObject = fluxo;
  let aberto = true;
  const fechar = () => { aberto = false; fluxo.getTracks().forEach((trilha) => trilha.stop()); fundo.remove(); };
  fundo.append(el('p', 'texto', 'Aponte a câmera para o código QR do santuário.'), video, botao('Cancelar', 'secundario', fechar));
  document.body.append(fundo);
  try {
    await video.play();
    const ler = await oLeitorDeCodigos();
    const quadro = document.createElement('canvas');
    while (aberto) {
      if (video.readyState >= 2 && video.videoWidth) {
        const escala = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight));
        quadro.width = Math.round(video.videoWidth * escala);
        quadro.height = Math.round(video.videoHeight * escala);
        quadro.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, quadro.width, quadro.height);
        const texto = await ler(quadro);
        if (texto && aberto) { fechar(); return oCodigoLido(texto); }
      }
      await new Promise((feito) => setTimeout(feito, 200));
    }
  } catch (erro) {
    if (aberto) fechar();
    dizer({ texto: 'Não foi possível ler o código: ' + erro.message + '.', cor: 'vermelho' });
  }
}

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 60000);

// ---------- o começo ----------

// (do pesquisador, 28/12/2026: «No celular não está aparecendo essas novas atualizações») A página procura versão nova ao
// abrir, ao voltar para o aplicativo e de tempos em tempos. Quando a nova fica pronta no aparelho: se a pessoa ainda não
// tocou em nada, a página recarrega sozinha; se já está usando, um aviso fica à vista, e tocar nele atualiza.
let montagem = '';                                  // a versão que está no aparelho, para se ver no menu
let mexeu = false;
let atualizou = false;                              // esta abertura é a da versão que acabou de chegar
try { atualizou = sessionStorage.getItem('santware-atualizou') === 'sim'; sessionStorage.removeItem('santware-atualizou'); } catch (_e) { /* sem a marca */ }
const atualizar = () => { try { sessionStorage.setItem('santware-atualizou', 'sim'); } catch (_e) { /* sem a marca */ } location.reload(); };
const dizerQueAtualizou = () => { if (atualizou && !haNova) avisar('O Santware foi atualizado' + (montagem ? ' (versão ' + montagem + ')' : '') + '.'); };
document.addEventListener('pointerdown', () => { mexeu = true; }, { once: true, capture: true });
$('aviso').addEventListener('click', () => { if (haNova) atualizar(); });
if ('serviceWorker' in navigator) {
  const tinha = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((registro) => {
    const procurar = () => registro.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') procurar(); });
    setInterval(procurar, 10 * 60000);
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!tinha) return;                             // a primeira instalação não é versão nova
    if (!mexeu) return atualizar();                  // a pessoa ainda não tocou em nada: recarrega e diz que atualizou
    haNova = true;
    avisar(AVISO_DA_NOVA, true);
  });
  fetch('versao.txt').then((veio) => (veio.ok ? veio.text() : '')).then((texto) => {
    if (/^[0-9a-f]{6,16}$/.test(texto)) { montagem = texto.slice(0, 6); if (typeof tela !== 'undefined' && tela) { oMenu(); dizerQueAtualizou(); } }
  }).catch(() => {});
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // o navegador não apaga o que se guardou

if (!sinc.convite) renovarAFicha();                             // (com um convite em andamento, a ida ao Google é a dele)
pedir('agir', { acao: null, campos: {} }).then((texto) => {
  avisar('');
  dizerQueAtualizou();
  mostrar(JSON.parse(texto));
  if (sinc.convite) return seguirOConvite();
  if (oAberto() != null) renovarAFicha(oAberto());             // o santuário compartilhado que ficou aberto
  sincronizar();
})
  .catch((erro) => avisar('O Santware não pôde abrir: ' + erro.message, true));
