(function(){
  let fecharAviso = 0;
  // Confirmação flutuante. Erros ficam até serem fechados ou substituídos.
  function avisar(texto, tipo) {
    let caixa = document.querySelector('.aviso');
    if (!caixa) {
      caixa = document.createElement('div');
      caixa.className = 'aviso';
      const conteudo = document.createElement('span');
      conteudo.setAttribute('role', 'status');
      const fechar = document.createElement('button');
      fechar.type = 'button';
      fechar.textContent = '×';
      fechar.setAttribute('aria-label', 'Fechar aviso');
      fechar.addEventListener('click', () => { caixa.hidden = true; });
      caixa.append(conteudo, fechar);
      document.body.append(caixa);
    }
    clearTimeout(fecharAviso);
    caixa.hidden = false;
    caixa.dataset.tipo = tipo;
    caixa.firstChild.textContent = texto;
    if (tipo !== 'erro') fecharAviso = setTimeout(() => { caixa.hidden = true; }, 4000);
  }
  function limparErro(local) {
    const caixa = local.querySelector(':scope > .feedback');
    if (caixa) caixa.remove();
    local.querySelectorAll('[aria-invalid]').forEach(campo => {
      campo.removeAttribute('aria-invalid');
      campo.removeAttribute('aria-describedby');
    });
  }
  function mensagem(texto, tipo, alvo) {
    if (alvo) limparErro(alvo);
    if (tipo !== 'erro' || !alvo) { avisar(texto, tipo || 'sucesso'); return; }
    const caixa = document.createElement('p');
    caixa.className = 'feedback';
    caixa.setAttribute('role', 'alert');
    caixa.textContent = texto;
    alvo.prepend(caixa);
  }
  function invalido(id, texto) {
    const campo = document.getElementById(id);
    const local = campo.closest('.cartao, .meta-item') || campo.parentElement;
    mensagem(texto, 'erro', local);
    const feedback = local.querySelector(':scope > .feedback');
    feedback.id = id + '-erro';
    campo.setAttribute('aria-invalid', 'true');
    campo.setAttribute('aria-describedby', feedback.id);
    campo.focus();
  }
  function abrir(id) {
    const formulario = document.getElementById(id);
    const dialogo = formulario && formulario.closest('dialog');
    if (!dialogo || dialogo.open) return;
    limparErro(formulario);
    dialogo.showModal();
    formulario.querySelector('input').focus();
  }
  // Uma edição cancelada não pode deixar valores para o próximo lançamento.
  // As páginas completam a limpeza ouvindo o evento 'reiniciar'.
  function reiniciar(dialogo) {
    const formulario = dialogo.querySelector('form');
    formulario.reset();
    limparErro(formulario);
    dialogo.dispatchEvent(new Event('reiniciar'));
  }
  document.querySelectorAll('dialog').forEach(dialogo => {
    // o navegador pode atrasar o 'close'; se já reabriu, não apagar o que foi digitado
    dialogo.addEventListener('close', () => { if (!dialogo.open) reiniciar(dialogo); });
    dialogo.querySelectorAll('[data-fechar]').forEach(botao => botao.addEventListener('click', () => dialogo.close()));
  });
  function dataValida(id, opcional) {
    const campo = document.getElementById(id);
    if (!campo.value.trim() && opcional) return true;
    const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(campo.value);
    const iso = partes && `${partes[3]}-${partes[2]}-${partes[1]}`;
    const data = iso && new Date(iso + 'T12:00:00Z');
    if (!data || !Number.isFinite(data.getTime()) || data.toISOString().slice(0,10) !== iso) {
      invalido(id, 'Informe uma data válida no formato dd/mm/aaaa.');
      return false;
    }
    return true;
  }
  document.querySelectorAll('[data-abrir]').forEach(botao => botao.addEventListener('click', () => {
    reiniciar(document.getElementById(botao.dataset.abrir).closest('dialog'));
    abrir(botao.dataset.abrir);
  }));
  document.querySelectorAll('[data-senha]').forEach(botao => botao.addEventListener('click', () => {
    const campo = document.getElementById(botao.dataset.senha);
    const mostrar = campo.type === 'password';
    campo.type = mostrar ? 'text' : 'password';
    botao.textContent = mostrar ? 'Ocultar senha' : 'Mostrar senha';
    botao.setAttribute('aria-pressed', String(mostrar));
  }));
  document.addEventListener('input', event => {
    if (event.target.matches('[aria-invalid="true"]')) {
      event.target.removeAttribute('aria-invalid');
      event.target.removeAttribute('aria-describedby');
    }
  });
  const original = auth.apiFetch;
  auth.apiFetch = async function(path, options) {
    const botao = document.activeElement;
    const local = document.querySelector('dialog[open] .cartao') || (botao && botao.closest('.cartao, .meta-item'));
    // silencioso: gravação automática, sem ação do usuário para confirmar.
    const escrita = options && !options.silencioso && ['POST','PUT','DELETE'].includes(options.method);
    const bloquear = escrita && botao && botao.tagName === 'BUTTON';
    const desabilitado = bloquear && botao.disabled;
    if (bloquear) botao.disabled = true;
    try {
      const dados = await original(path, options);
      if (escrita && dados && !path.startsWith('/auth/')) mensagem(options.method === 'DELETE' ? 'Item removido.' : 'Alterações salvas.', 'sucesso', local);
      return dados;
    } catch (erro) {
      if (!path.startsWith('/auth/')) mensagem((erro.data && erro.data.erro) || 'Não foi possível concluir a operação. Confira sua conexão e tente novamente. Os campos preenchidos foram mantidos.', 'erro', local);
      throw erro;
    } finally {
      if (bloquear) botao.disabled = desabilitado;
    }
  };
  window.interfaceOMV = { mensagem, invalido, abrir, dataValida };
})();
