(function(){

  const formatarMoeda = (v) => 'R$ ' + (Number(v)||0).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const formatarPercentual = (v) => (Number(v)||0).toLocaleString('pt-BR', {minimumFractionDigits:1, maximumFractionDigits:1}) + '%';
  // Escapa &, <, >, " e '. O texto escaping só de &, < e > não bastava: os
  // mesmos valores são interpolados dentro de atributos (aria-label="..."), e
  // uma aspa não escapada permitia injetar atributos novos no elemento.
  const escaparHtml = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const formatarDataBR = (iso) => (iso||'').split('-').reverse().join('/');
  const formatarDataInput = (iso) => iso ? iso.split('-').reverse().join('/') : '';
  const converterDataParaISO = (v) => {
    const partes = (v||'').split('/');
    if(partes.length !== 3) return v||'';
    const [d,m,a] = partes;
    return a+'-'+m+'-'+d;
  };
  function mascaraData(el){
    el.addEventListener('input', function(){
      let v = this.value.replace(/\D/g, '');
      if(v.length>2) v = v.slice(0,2)+'/'+v.slice(2);
      if(v.length>5) v = v.slice(0,5)+'/'+v.slice(5);
      if(v.length>10) v = v.slice(0,10);
      this.value = v;
    });
  }

  // os campos em R$ são type=text para aceitar a máscara 1.234,56; com
  // type=number o navegador rejeita a vírgula e parseFloat leria 1.234.
  const parseDecimal = (v) => {
    if(typeof v === 'number') return v;
    let s = String(v == null ? '' : v).trim().replace(/[R$\s ]/g, '');
    if(!s) return NaN;
    if(s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    s = s.replace(/[^\d.-]/g, '');
    if(!s || s === '-' || s === '.' || s === '-.') return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  };

  // A máscara precisa remontar o texto a partir dos dígitos digitados, e não a
  // partir do próprio valor já formatado. Reformatar o texto formatado a cada
  // tecla truncava o número: "434857,72" virava "4,04" e o valor era salvo
  // errado. A vírgula é o único separador decimal; o resto é reais.
  function mascaraMoeda(el){
    el.addEventListener('input', function(){
      const limpo = this.value.replace(/[^\d,]/g, '');
      if(!limpo){
        this.value = '';
        return;
      }
      const partes = limpo.split(',');
      const inteiro = (partes.shift() || '').replace(/^0+(?=\d)/, '');
      const centavos = partes.join('').replace(/\D/g, '');
      if(!centavos){
        this.value = inteiro + (limpo.endsWith(',') ? ',' : '');
        return;
      }
      this.value = Number(inteiro || 0).toLocaleString('pt-BR') + ',' + centavos.slice(0, 2);
    });
    el.addEventListener('blur', function(){
      const n = parseDecimal(this.value);
      this.value = Number.isFinite(n)
        ? n.toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 })
        : '';
    });
  }

  const formatarMoedaInput = (v) => {
    const n = Number(v);
    if(!Number.isFinite(n)) return '';
    return n.toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 });
  };

  const ICONE_BASE = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
  const ICONES = {
    editar: '<svg ' + ICONE_BASE + '><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    remover: '<svg ' + ICONE_BASE + '><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
  };
  const NOMES_MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const chaveMesAtual = () => new Date().toISOString().slice(0,7);
  const formatarChaveMes = (chave) => {
    const [ano, mes] = chave.split('-');
    return NOMES_MESES[parseInt(mes,10)-1] + ' de ' + ano;
  };
  // Verde e vermelho ficam separados de propósito: em fatia de pizza ficariam
  // vizinhos e o gráfico pareceria "dar ruim". O cinza é sempre o fallback.
  const CORES_CATEGORIA_GASTO = {
    'Moradia':'#4C8DFF','Alimentação':'#E0B94A','Transporte':'#5AC8D8','Lazer':'#F28B82',
    'Saúde':'#B57BEE','Educação':'#3DD68C','Outros':'#9AA0A8'
  };
  const CORES_CATEGORIA_RECEITA = {
    'Salário':'#3DD68C','Estágio':'#4C8DFF','Freelance':'#E0B94A','Outros':'#9AA0A8'
  };

  if (!auth.isLoggedIn()) {
    window.location.href = '/login';
    return;
  }

  function normalizarGasto(r){
    return {
      id: r.id,
      desc: r.descricao || r.desc,
      cat: r.categoria || r.cat,
      valor: Number(r.valor),
      data: (r.data || '').slice(0,10),
      fixa: r.fixa ?? false
    };
  }
  function normalizarReceita(r){
    return {
      id: r.id,
      desc: r.descricao || r.desc,
      cat: r.categoria || r.cat,
      valor: Number(r.valor),
      data: (r.data || '').slice(0,10)
    };
  }

  let estado = { receitas: [], gastos: [] };
  const graficos = { gastos: null, receitas: null };
  let editandoGastoId = null;
  let editandoReceitaId = null;
  let copiaEmCurso = Promise.resolve();
  let mesesDisponiveis = [];
  // categoria escolhida no gráfico; null mostra todos os lançamentos
  const filtro = { gastos: null, receitas: null };

  const mesSelecionado = () => document.getElementById('filtro-mes').value || chaveMesAtual();

  async function carregarEstado(){
    const statusEl = document.getElementById('status-salvamento');
    // recarregar no meio de uma cópia traria a lista sem as novas despesas
    await copiaEmCurso;
    try{
      const [gastosRes, receitasRes] = await Promise.all([
        auth.apiFetch('/gastos'),
        auth.apiFetch('/receitas')
      ]);
      let listaG = gastosRes && gastosRes.gastos ? gastosRes.gastos : Array.isArray(gastosRes) ? gastosRes : [];
      let listaR = receitasRes && receitasRes.receitas ? receitasRes.receitas : Array.isArray(receitasRes) ? receitasRes : [];
      estado.gastos = listaG.map(normalizarGasto);
      estado.receitas = listaR.map(normalizarReceita);
      statusEl.textContent = 'dados carregados';
    }catch(e){
      statusEl.textContent = 'erro ao carregar dados';
    }
    renderizarTudo();
  }

  // Volta o formulário para "novo lançamento", inclusive após cancelar uma edição.
  function prepararNovoGasto(){
    editandoGastoId = null;
    document.getElementById('gasto-data').value = formatarDataInput(new Date().toISOString().slice(0,10));
    document.getElementById('gasto-titulo').textContent = 'Nova despesa';
    document.getElementById('gasto-botao-adicionar').textContent = 'Adicionar despesa';
  }
  function prepararNovaReceita(){
    editandoReceitaId = null;
    document.getElementById('receita-data').value = formatarDataInput(new Date().toISOString().slice(0,10));
    document.getElementById('receita-titulo').textContent = 'Nova receita';
    document.getElementById('receita-botao-adicionar').textContent = 'Adicionar receita';
  }
  document.getElementById('dialogo-gasto').addEventListener('reiniciar', prepararNovoGasto);
  document.getElementById('dialogo-receita').addEventListener('reiniciar', prepararNovaReceita);
  prepararNovoGasto();
  prepararNovaReceita();

  mascaraData(document.getElementById('gasto-data'));
  mascaraData(document.getElementById('receita-data'));
  mascaraMoeda(document.getElementById('gasto-valor'));
  mascaraMoeda(document.getElementById('receita-valor'));

  function renderizarFiltroMes(){
    const select = document.getElementById('filtro-mes');
    const anterior = select.value;
    const conjuntoMeses = new Set();
    estado.gastos.forEach(g => { if (g.data) conjuntoMeses.add(g.data.slice(0,7)); });
    estado.receitas.forEach(r => { if (r.data) conjuntoMeses.add(r.data.slice(0,7)); });
    conjuntoMeses.add(chaveMesAtual());
    const meses = Array.from(conjuntoMeses).sort().reverse();
    select.innerHTML = meses.map(m=> `<option value="${m}">${formatarChaveMes(m)}</option>`).join('');
    select.value = meses.includes(anterior) ? anterior : chaveMesAtual();
    mesesDisponiveis = meses;
    // a lista vai do mês mais recente para o mais antigo
    const posicao = meses.indexOf(select.value);
    document.getElementById('mes-anterior').disabled = posicao === meses.length - 1;
    document.getElementById('mes-seguinte').disabled = posicao === 0;
  }

  function trocarMes(){
    filtro.gastos = null;
    filtro.receitas = null;
    renderizarTudo();
  }
  function andarMes(passo){
    const destino = mesesDisponiveis[mesesDisponiveis.indexOf(mesSelecionado()) + passo];
    if(!destino) return;
    document.getElementById('filtro-mes').value = destino;
    trocarMes();
  }
  document.getElementById('filtro-mes').addEventListener('change', trocarMes);
  document.getElementById('mes-anterior').addEventListener('click', () => andarMes(1));
  document.getElementById('mes-seguinte').addEventListener('click', () => andarMes(-1));

  // O servidor decide o que copiar e garante que cada despesa fixa seja
  // repetida uma única vez; aqui só evitamos a chamada quando nada falta.
  function faltamFixas(mes){
    const mesAnterior = estado.gastos.map(g => g.data.slice(0,7)).filter(m => m < mes).sort().pop();
    if (!mesAnterior) return false;
    const descricoesExistentes = new Set(
      estado.gastos.filter(g => g.data.slice(0,7) === mes).map(g => g.desc)
    );
    return estado.gastos.some(g => g.data.slice(0,7) === mesAnterior && g.fixa && !descricoesExistentes.has(g.desc));
  }

  async function copiarFixas(mes){
    if (!faltamFixas(mes)) return;
    try{
      const res = await auth.apiFetch('/gastos', {
        method: 'POST',
        silencioso: true,
        body: JSON.stringify({ copiarFixasPara: mes })
      });
      const idsAtuais = new Set(estado.gastos.map(g => g.id));
      const novos = ((res && res.gastos) || []).map(normalizarGasto).filter(g => !idsAtuais.has(g.id));
      if (!novos.length) return;
      estado.gastos.push(...novos);
      renderizarTudo();
    }catch(e){
      document.getElementById('status-salvamento').textContent = 'erro ao copiar despesas fixas';
    }
  }

  function renderizarTudo(){
    renderizarFiltroMes();
    const mes = mesSelecionado();
    renderizarResumo(mes);
    renderizarLancamentos('gastos', mes);
    renderizarLancamentos('receitas', mes);
    copiaEmCurso = copiarFixas(mes);
  }

  function renderizarResumo(mes){
    const gastosDoMes = estado.gastos.filter(g => g.data && g.data.slice(0,7) === mes);
    const receitasDoMes = estado.receitas.filter(r => r.data && r.data.slice(0,7) === mes);
    const totalDespesas = gastosDoMes.reduce((s,g)=>s+g.valor,0);
    const totalReceitas = receitasDoMes.reduce((s,r)=>s+r.valor,0);
    const saldo = totalReceitas - totalDespesas;

    const uso = totalReceitas > 0 ? totalDespesas / totalReceitas * 100 : 0;

    document.getElementById('resumo-indicadores').innerHTML = `
      <div class="indicador indicador--principal"><div class="indicador-rotulo">Saldo do mês</div><div class="indicador-valor ${saldo>=0?'positivo':'negativo'}">${formatarMoeda(saldo)}</div></div>
      <div class="indicador"><div class="indicador-rotulo">Receitas</div><div class="indicador-valor">${formatarMoeda(totalReceitas)}</div></div>
      <div class="indicador"><div class="indicador-rotulo">Despesas</div><div class="indicador-valor">${formatarMoeda(totalDespesas)}</div></div>
      ${totalReceitas > 0 ? `<div class="indicador indicador--uso"><div class="indicador-rotulo">${formatarPercentual(uso)} das receitas já foram gastas</div><div class="barra-trilho"><div class="barra-preenchimento${uso > 100 ? ' excedida' : ''}" style="width:${Math.min(100, uso)}%"></div></div></div>` : ''}
    `;
  }

  // ---------- GASTOS ----------

  async function adicionarOuAtualizarGasto(event){
    event.preventDefault();
    const desc = document.getElementById('gasto-descricao').value.trim();
    const cat = document.getElementById('gasto-categoria').value;
    const valor = parseDecimal(document.getElementById('gasto-valor').value);
    const data = converterDataParaISO(document.getElementById('gasto-data').value) || new Date().toISOString().slice(0,10);
    if (!desc) { interfaceOMV.invalido('gasto' + '-descricao', 'Informe uma descrição.'); return; }
    if (!Number.isFinite(valor) || valor <= 0) { interfaceOMV.invalido('gasto' + '-valor', 'Informe um valor maior que zero.'); return; }
    if (!interfaceOMV.dataValida('gasto' + '-data', true)) return;
    const fixa = document.getElementById('gasto-fixa').checked;
    const statusEl = document.getElementById('status-salvamento');
    const botao = document.getElementById('gasto-botao-adicionar');
    botao.disabled = true;

    try{
      if(editandoGastoId){
        await auth.apiFetch('/gastos', {
          method: 'PUT',
          body: JSON.stringify({ id: editandoGastoId, descricao: desc, categoria: cat, valor: valor, data: data, fixa: fixa })
        });
      } else {
        await auth.apiFetch('/gastos', {
          method: 'POST',
          body: JSON.stringify({ descricao: desc, categoria: cat, valor: valor, data: data, fixa: fixa })
        });
      }
      document.getElementById('dialogo-gasto').close();
      statusEl.textContent = 'salvo';
    }catch(e){
      statusEl.textContent = 'erro ao salvar';
      return;
    }finally{
      botao.disabled = false;
    }
    await carregarEstado();
  }

  document.getElementById('form-gasto').addEventListener('submit', adicionarOuAtualizarGasto);

  async function removerGasto(id){
    const item = estado.gastos.find(item => item.id === id);
    if (!item || !window.confirm('Excluir despesa "' + item.desc + '"? Esta ação não pode ser desfeita.')) return;
    const statusEl = document.getElementById('status-salvamento');
    try{
      await auth.apiFetch('/gastos', {
        method: 'DELETE',
        body: JSON.stringify({ id: id })
      });
      statusEl.textContent = 'removido';
      await carregarEstado();
    }catch(e){
      statusEl.textContent = 'erro ao remover';
    }
  }

  function editarGasto(id){
    const g = estado.gastos.find(g => g.id === id);
    if(!g) return;
    document.getElementById('gasto-descricao').value = g.desc;
    document.getElementById('gasto-categoria').value = g.cat;
    document.getElementById('gasto-valor').value = formatarMoedaInput(g.valor);
    document.getElementById('gasto-data').value = formatarDataInput(g.data);
    document.getElementById(g.fixa ? 'gasto-fixa' : 'gasto-variavel').checked = true;
    editandoGastoId = id;
    document.getElementById('gasto-titulo').textContent = 'Editar despesa';
    document.getElementById('gasto-botao-adicionar').textContent = 'Salvar alteração';
    interfaceOMV.abrir('form-gasto');
  }

  // ---------- RECEITAS ----------

  document.getElementById('form-receita').addEventListener('submit', async (event)=>{
    event.preventDefault();
    const desc = document.getElementById('receita-descricao').value.trim();
    const cat = document.getElementById('receita-categoria').value;
    const valor = parseDecimal(document.getElementById('receita-valor').value);
    const data = converterDataParaISO(document.getElementById('receita-data').value) || new Date().toISOString().slice(0,10);
    if (!desc) { interfaceOMV.invalido('receita' + '-descricao', 'Informe uma descrição.'); return; }
    if (!Number.isFinite(valor) || valor <= 0) { interfaceOMV.invalido('receita' + '-valor', 'Informe um valor maior que zero.'); return; }
    if (!interfaceOMV.dataValida('receita' + '-data', true)) return;
    const statusEl = document.getElementById('status-salvamento');
    const botao = document.getElementById('receita-botao-adicionar');
    botao.disabled = true;
    try{
      if(editandoReceitaId){
        await auth.apiFetch('/receitas', {
          method: 'PUT',
          body: JSON.stringify({ id: editandoReceitaId, descricao: desc, categoria: cat, valor: valor, data: data })
        });
      } else {
        await auth.apiFetch('/receitas', {
          method: 'POST',
          body: JSON.stringify({ descricao: desc, categoria: cat, valor: valor, data: data })
        });
      }
      document.getElementById('dialogo-receita').close();
      statusEl.textContent = 'salvo';
      await carregarEstado();
    }catch(e){
      statusEl.textContent = 'erro ao salvar';
    }finally{
      botao.disabled = false;
    }
  });

  async function removerReceita(id){
    const item = estado.receitas.find(item => item.id === id);
    if (!item || !window.confirm('Excluir receita "' + item.desc + '"? Esta ação não pode ser desfeita.')) return;
    const statusEl = document.getElementById('status-salvamento');
    try{
      await auth.apiFetch('/receitas', {
        method: 'DELETE',
        body: JSON.stringify({ id: id })
      });
      statusEl.textContent = 'removido';
      await carregarEstado();
    }catch(e){
      statusEl.textContent = 'erro ao remover';
    }
  }

  function editarReceita(id){
    const r = estado.receitas.find(r => r.id === id);
    if(!r) return;
    document.getElementById('receita-descricao').value = r.desc;
    document.getElementById('receita-categoria').value = r.cat;
    document.getElementById('receita-valor').value = formatarMoedaInput(r.valor);
    document.getElementById('receita-data').value = formatarDataInput(r.data);
    editandoReceitaId = id;
    document.getElementById('receita-titulo').textContent = 'Editar receita';
    document.getElementById('receita-botao-adicionar').textContent = 'Salvar alteração';
    interfaceOMV.abrir('form-receita');
  }

  // ---------- LISTAS E GRÁFICOS ----------

  const TIPOS = {
    gastos: { prefixo:'gasto', nome:'despesa', cores:CORES_CATEGORIA_GASTO, editar:editarGasto, remover:removerGasto },
    receitas: { prefixo:'receita', nome:'receita', cores:CORES_CATEGORIA_RECEITA, editar:editarReceita, remover:removerReceita }
  };
  const corDe = (tipo, categoria) => TIPOS[tipo].cores[categoria] || '#8A8775';

  function renderizarLancamentos(tipo, mes){
    const doMes = estado[tipo].filter(i => i.data.slice(0,7) === mes);
    if(!doMes.some(i => i.cat === filtro[tipo])) filtro[tipo] = null;
    renderizarTabela(tipo, mes, doMes);
    renderizarDistribuicao(tipo, mes, doMes);
  }

  // Clicar de novo na mesma categoria remove o filtro.
  function filtrarCategoria(tipo, categoria){
    filtro[tipo] = filtro[tipo] === categoria ? null : categoria;
    const mes = mesSelecionado();
    renderizarTabela(tipo, mes, estado[tipo].filter(i => i.data.slice(0,7) === mes));
    marcarFiltro(tipo);
  }

  function marcarFiltro(tipo){
    const legenda = document.getElementById('legenda-' + tipo);
    legenda.classList.toggle('filtrada', filtro[tipo] !== null);
    legenda.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.categoria === filtro[tipo])));
  }

  function renderizarTabela(tipo, mes, doMes){
    const { prefixo, nome, editar, remover } = TIPOS[tipo];
    const visiveis = doMes
      .filter(i => filtro[tipo] === null || i.cat === filtro[tipo])
      .sort((a,b) => b.data.localeCompare(a.data));
    document.getElementById(prefixo + '-total').textContent = formatarMoeda(visiveis.reduce((s,i) => s + i.valor, 0));
    const corpo = document.getElementById(prefixo + '-tabela-corpo');
    if(visiveis.length === 0){
      corpo.innerHTML = '<tr class="linha-vazia"><td colspan="5">Nenhuma ' + nome + ' lançada em ' + formatarChaveMes(mes) + '</td></tr>';
      return;
    }
    corpo.innerHTML = '';
    visiveis.forEach(i => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="data-lancamento">${formatarDataBR(i.data).slice(0,5)}</td>
        <td class="descricao">${escaparHtml(i.desc)}${i.fixa ? ' <span class="etiqueta-fixa">fixa</span>' : ''}</td>
        <td class="categoria"><span class="etiqueta"><span class="ponto-legenda" style="background:${corDe(tipo, i.cat)}"></span>${escaparHtml(i.cat)}</span></td>
        <td class="numero">${formatarMoeda(i.valor)}</td>
        <td class="celula-acoes">
          <button class="botao-icone" data-editar title="Editar" aria-label="Editar ${escaparHtml(i.desc)}">${ICONES.editar}</button>
          <button class="botao-icone botao-perigo" data-remover title="Remover" aria-label="Remover ${escaparHtml(i.desc)}">${ICONES.remover}</button>
        </td>
      `;
      tr.querySelector('[data-editar]').addEventListener('click', () => editar(i.id));
      tr.querySelector('[data-remover]').addEventListener('click', () => remover(i.id));
      corpo.appendChild(tr);
    });
  }

  function renderizarDistribuicao(tipo, mes, doMes){
    const porCategoria = {};
    doMes.forEach(i => porCategoria[i.cat] = (porCategoria[i.cat] || 0) + i.valor);
    const categorias = Object.entries(porCategoria).sort((a,b) => b[1] - a[1]);
    const total = categorias.reduce((s,c) => s + c[1], 0);

    if(graficos[tipo]) graficos[tipo].destroy();
    graficos[tipo] = null;
    document.getElementById('distribuicao-' + tipo).hidden = categorias.length === 0;
    if(!categorias.length) return;

    const legenda = document.getElementById('legenda-' + tipo);
    legenda.innerHTML = categorias.map(([categoria, valor]) => `
      <button type="button" class="legenda-item" data-categoria="${escaparHtml(categoria)}">
        <span class="ponto-legenda" style="background:${corDe(tipo, categoria)}"></span>
        <span>${escaparHtml(categoria)}</span>
        <span>${formatarMoeda(valor)}</span>
        <span class="pct">${Math.round(valor / total * 100)}%</span>
      </button>`).join('');
    legenda.querySelectorAll('button').forEach(b => b.addEventListener('click', () => filtrarCategoria(tipo, b.dataset.categoria)));
    marcarFiltro(tipo);

    graficos[tipo] = new Chart(document.getElementById('grafico-' + tipo), {
      type:'doughnut',
      data:{
        labels:categorias.map(c => c[0]),
        datasets:[{ data:categorias.map(c => c[1]), backgroundColor:categorias.map(c => corDe(tipo, c[0])), borderWidth:0, spacing:2, hoverOffset:6 }]
      },
      options:{
        responsive:true, maintainAspectRatio:false, cutout:'70%', layout:{ padding:4 },
        onClick:(evento, partes) => { if(partes.length) filtrarCategoria(tipo, categorias[partes[0].index][0]); },
        onHover:(evento, partes) => { evento.native.target.style.cursor = partes.length ? 'pointer' : 'default'; },
        plugins:{
          legend:{ display:false },
          tooltip:{ backgroundColor:'#16305a', padding:10, cornerRadius:8, callbacks:{ label:(item) => ' ' + formatarMoeda(item.raw) } }
        },
        animation:{ duration:400 }
      }
    });
  }

  carregarEstado();

})();