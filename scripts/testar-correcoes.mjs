import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';

const require = createRequire(import.meta.url);
const jwt = require('jsonwebtoken');
const validar = require('../api/_lib/validar.js');
const ler = (caminho) => readFileSync(new URL('../' + caminho, import.meta.url), 'utf8');
const esperar = () => new Promise((resolve) => setTimeout(resolve, 20));
const mesAtual = new Date().toISOString().slice(0, 7);
const mesPassado = (() => {
  const d = new Date(mesAtual + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
})();

function criarResposta() {
  return {
    statusCode: 200, headersSent: false, setHeader() {},
    status(codigo) { this.statusCode = codigo; return this; },
    json(dados) { this.body = dados; this.headersSent = true; return this; }
  };
}

// Executa um módulo da API com as dependências simuladas.
function carregarModulo(caminho, dependencias, extras = {}) {
  const modulo = { exports: {} };
  vm.runInNewContext(ler(caminho), {
    module: modulo, console: { error() {} }, ...extras,
    require(nome) {
      const chave = Object.keys(dependencias).find((d) => nome.endsWith(d));
      if (!chave) throw new Error('Dependência não prevista: ' + nome);
      return dependencias[chave];
    }
  });
  return modulo.exports;
}

// Executa um script de página com um DOM mínimo.
async function abrirPagina(script, responder) {
  const elementos = new Map();
  const criarElemento = () => {
    const eventos = {};
    const filhos = new Map();
    const el = {
      value: '', textContent: '', innerHTML: '', checked: false, disabled: false,
      style: {}, dataset: {}, parentElement: {}, eventos,
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(tipo, fn) { (eventos[tipo] ||= []).push(fn); },
      querySelector(seletor) { if (!filhos.has(seletor)) filhos.set(seletor, criarElemento()); return filhos.get(seletor); },
      querySelectorAll: () => [], appendChild() {}, append() {}, setAttribute() {}, focus() {}, closest: () => null
    };
    return el;
  };
  const elemento = (id) => { if (!elementos.has(id)) elementos.set(id, criarElemento()); return elementos.get(id); };
  const chamadas = [];
  const janela = {
    document: {
      getElementById: elemento, createElement: criarElemento, addEventListener() {},
      querySelector: () => null, querySelectorAll: () => [], visibilityState: 'visible'
    },
    auth: {
      isLoggedIn: () => true,
      async apiFetch(caminho, opcoes = {}) {
        const chamada = { caminho, metodo: opcoes.method || 'GET', corpo: opcoes.body && JSON.parse(opcoes.body) };
        chamadas.push(chamada);
        return responder(chamada);
      }
    },
    interfaceOMV: { mensagem() {}, invalido() {}, abrir() {}, dataValida: () => true },
    Chart: class { destroy() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    localStorage: { getItem: () => null, setItem() {} },
    setInterval() {}, setTimeout, AbortSignal, console
  };
  janela.window = { confirm: () => true, scrollTo() {}, location: {} };
  vm.runInNewContext(ler(script), janela);
  await esperar();
  return {
    elemento, chamadas,
    async disparar(id, tipo) {
      const el = elemento(id);
      for (const fn of el.eventos[tipo] || []) await fn.call(el, { preventDefault() {}, target: el, currentTarget: el });
      await esperar();
    }
  };
}

// ------------------------------------------------ 1. despesas fixas
const aluguel = { id: 'a1', descricao: 'Aluguel', categoria: 'Moradia', valor: '1500.00', data: mesPassado + '-05', fixa: true };

function abrirPainel(gastos, copiados) {
  return abrirPagina('JS/principal.js', ({ caminho, metodo }) => {
    if (caminho === '/receitas') return { receitas: [] };
    return metodo === 'GET' ? { gastos } : { gastos: copiados };
  });
}

test('fixas: painel pede a cópia ao servidor uma única vez e soma o resultado', async () => {
  const pagina = await abrirPainel([aluguel], [{ ...aluguel, id: 'b2', data: mesAtual + '-01' }]);
  const escritas = pagina.chamadas.filter((c) => c.metodo === 'POST');
  assert.deepEqual(escritas.map((c) => c.corpo), [{ copiarFixasPara: mesAtual }]);
  assert.match(pagina.elemento('resumo-indicadores').innerHTML, /1\.500,00/);
});

test('fixas: cópia já excluída não é recriada pelo painel', async () => {
  const pagina = await abrirPainel([aluguel], []);
  assert.equal(pagina.chamadas.filter((c) => c.metodo === 'POST').length, 1);
  assert.doesNotMatch(pagina.elemento('resumo-indicadores').innerHTML, /1\.500,00/);
});

test('fixas: falha ao copiar é informada', async () => {
  const pagina = await abrirPagina('JS/principal.js', ({ caminho, metodo }) => {
    if (metodo === 'POST') throw new Error('fora do ar');
    return caminho === '/receitas' ? { receitas: [] } : { gastos: [aluguel] };
  });
  assert.equal(pagina.elemento('status-salvamento').textContent, 'erro ao copiar despesas fixas');
});

function prepararGastos() {
  const chamadas = [];
  const handler = carregarModulo('api/gastos.js', {
    '/db': { query: async (sql, params) => { chamadas.push({ sql, params: Array.from(params) }); return { rows: [] }; } },
    '/autenticar': { autenticar: (req, res, next) => { req.usuario = { id: 'titular' }; return next(); } },
    '/validar': validar
  });
  return { chamadas, async copiar(mes) {
    const res = criarResposta();
    await handler({ method: 'POST', body: { copiarFixasPara: mes, usuario_id: 'outro' } }, res);
    await esperar();
    return res;
  } };
}

test('fixas: API copia só do titular e marca a origem como copiada', async () => {
  const api = prepararGastos();
  assert.equal((await api.copiar('2026-12')).statusCode, 200);
  assert.deepEqual(api.chamadas[0].params, ['titular', '2026-12-01']);
  assert.match(api.chamadas[0].sql, /SET fixa_copiada = true/);
  assert.match(api.chamadas[0].sql, /AND NOT fixa_copiada/);
});

test('fixas: API rejeita mês inválido', async () => {
  for (const mes of ['2026-13', '2026-1', '', null, 202612]) {
    const api = prepararGastos();
    assert.equal((await api.copiar(mes)).statusCode, 400);
    assert.equal(api.chamadas.length, 0);
  }
});

// ------------------------------------------------ 2. sessão
const SEGREDO = randomBytes(32).toString('hex');

async function autenticarCom(query, token = jwt.sign({ id: 'u1', ver: 1 }, SEGREDO)) {
  const { autenticar } = carregarModulo('api/_lib/autenticar.js', { jsonwebtoken: jwt, '/db': { query } },
    { process: { env: { JWT_SECRET: SEGREDO } } });
  const res = criarResposta();
  let liberado = false;
  await autenticar({ headers: { authorization: 'Bearer ' + token } }, res, () => { liberado = true; });
  return { status: res.statusCode, liberado };
}

test('sessão: banco indisponível responde 503, e não 401', async () => {
  const falha = async () => { throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }); };
  assert.deepEqual(await autenticarCom(falha), { status: 503, liberado: false });
});

test('sessão: token inválido, revogado ou de conta inexistente continua 401', async () => {
  const versao = (n) => async () => ({ rows: [{ token_version: n }] });
  assert.deepEqual(await autenticarCom(versao(1), 'invalido'), { status: 401, liberado: false });
  assert.deepEqual(await autenticarCom(versao(2)), { status: 401, liberado: false });
  assert.deepEqual(await autenticarCom(async () => ({ rows: [] })), { status: 401, liberado: false });
  assert.equal((await autenticarCom(versao(1))).liberado, true);
});

// ------------------------------------------------ 3. status das cotações
const acao = (nome) => ({ id: nome, nome, tipo: 'Ações', quantidade: '1', precoMedio: '10' });

function abrirInvestimentos(investimentos, { cotacoes = {}, falhaAoSalvar = false } = {}) {
  return abrirPagina('JS/investimentos.js', ({ caminho, metodo }) => {
    if (caminho.startsWith('/cotacoes')) return { 'cotações': cotacoes };
    if (metodo === 'PUT' && falhaAoSalvar) throw new Error('fora do ar');
    return { investimentos };
  });
}

test('cotações: status reflete sucesso, falta de cotação e falha ao salvar', async () => {
  const status = async (...args) => (await abrirInvestimentos(...args)).elemento('status-salvamento').textContent;
  const preco = { preco: 12 };
  assert.equal(await status([acao('PETR4')], { cotacoes: { PETR4: preco } }), 'tudo salvo');
  assert.equal(await status([acao('PETR4'), acao('XXXX3')], { cotacoes: { PETR4: preco } }), '1 ativo(s) sem cotação');
  assert.equal(await status([acao('PETR4')], { cotacoes: { PETR4: preco }, falhaAoSalvar: true }), '1 cotação(ões) não salva(s)');
  assert.equal(await status([acao('PETR4'), { ...acao('Quadro'), tipo: 'Outros' }], { cotacoes: { PETR4: preco } }), 'tudo salvo');
});

// ------------------------------------------------ 4. tipo do investimento
test('tipo: nome só define o tipo quando é conclusivo', async () => {
  const casos = {
    PETR4: 'Ações', btc: 'Criptomoedas', HGLG11: 'FIIs', TAEE11: 'Ações', BOVA11: 'Fundos',
    CDB: 'Renda Fixa', 'LCI Banco X': 'Renda Fixa', 'Tesouro Selic 2029': 'Tesouro Direto',
    Nubank: 'inicial', constructor: 'inicial'
  };
  const pagina = await abrirInvestimentos([]);
  for (const [nome, esperado] of Object.entries(casos)) {
    pagina.elemento('investimento-tipo').value = 'inicial';
    pagina.elemento('investimento-nome').value = nome;
    await pagina.disparar('investimento-nome', 'blur');
    assert.equal(pagina.elemento('investimento-tipo').value, esperado, nome);
  }
});

test('tipo: escolha do usuário não é substituída', async () => {
  const pagina = await abrirInvestimentos([]);
  pagina.elemento('investimento-tipo').value = 'Fundos';
  await pagina.disparar('investimento-tipo', 'change');
  pagina.elemento('investimento-nome').value = 'HGLG11';
  await pagina.disparar('investimento-nome', 'blur');
  assert.equal(pagina.elemento('investimento-tipo').value, 'Fundos');
});
