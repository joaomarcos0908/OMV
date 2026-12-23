const { query } = require('./_lib/db');
const { autenticar } = require('./_lib/autenticar');
const { textoValido, valorValido, dataISOValida, mesISOValido, uuidValido, categoriaGastoValida } = require('./_lib/validar');

// Repete no mês pedido ($2 = primeiro dia) as despesas fixas do último mês
// anterior com gastos. O UPDATE marca e trava as origens na mesma instrução:
// cada despesa é copiada uma única vez, mesmo com requisições simultâneas.
const SQL_COPIAR_FIXAS = `
  WITH origem AS (
    UPDATE gastos SET fixa_copiada = true
     WHERE usuario_id = $1::uuid
       AND fixa
       AND NOT fixa_copiada
       AND data < $2::date
       AND data >= (
         SELECT date_trunc('month', max(data))::date
           FROM gastos WHERE usuario_id = $1::uuid AND data < $2::date
       )
    RETURNING descricao, categoria, valor
  )
  INSERT INTO gastos (usuario_id, descricao, categoria, valor, data, fixa)
  SELECT $1::uuid, o.descricao, o.categoria, o.valor, $2::date, true
    FROM origem o
   WHERE NOT EXISTS (
     SELECT 1 FROM gastos g
      WHERE g.usuario_id = $1::uuid
        AND g.descricao = o.descricao
        AND g.data >= $2::date
        AND g.data < $2::date + interval '1 month'
   )
  RETURNING id, descricao, categoria, valor, data, fixa, criado_em`;

async function handler(req, res) {
  autenticar(req, res, async () => {
    const usuarioId = req.usuario.id;

    if (req.method === 'GET') {
      try {
        const result = await query(
          'SELECT id, descricao, categoria, valor, data, fixa, criado_em FROM gastos WHERE usuario_id = $1 ORDER BY criado_em DESC',
          [usuarioId]
        );
        return res.status(200).json({ gastos: result.rows });
      } catch (err) {
        console.error('Erro ao buscar gastos:', err.code || 'INTERNAL');
        return res.status(500).json({ erro: 'Erro interno do servidor' });
      }
    }

    if (req.method === 'POST') {
      const { descricao, categoria, valor, data, fixa, copiarFixasPara } = req.body || {};
      if (copiarFixasPara !== undefined) {
        if (!mesISOValido(copiarFixasPara)) return res.status(400).json({ erro: 'Mês inválido (YYYY-MM)' });
        try {
          const result = await query(SQL_COPIAR_FIXAS, [usuarioId, copiarFixasPara + '-01']);
          return res.status(200).json({ gastos: result.rows });
        } catch (err) {
          console.error('Erro ao copiar despesas fixas:', err.code || 'INTERNAL');
          return res.status(500).json({ erro: 'Erro interno do servidor' });
        }
      }
      if (!descricao || !categoria || valor === undefined || valor === null || !data) {
        return res.status(400).json({ erro: 'Descrição, categoria, valor e data são obrigatórios' });
      }
      if (!textoValido(descricao, 1, 200)) return res.status(400).json({ erro: 'Descrição inválida (1-200 caracteres)' });
      if (!categoriaGastoValida(categoria)) return res.status(400).json({ erro: 'Categoria inválida' });
      if (!valorValido(valor)) return res.status(400).json({ erro: 'Valor inválido' });
      if (!dataISOValida(data)) return res.status(400).json({ erro: 'Data inválida (YYYY-MM-DD)' });
      try {
        const result = await query(
          'INSERT INTO gastos (usuario_id, descricao, categoria, valor, data, fixa) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, descricao, categoria, valor, data, fixa, criado_em',
          [usuarioId, String(descricao).trim(), String(categoria).trim(), Number(valor), data, !!fixa]
        );
        return res.status(201).json({ gasto: result.rows[0] });
      } catch (err) {
        console.error('Erro ao criar gasto:', err.code || 'INTERNAL');
        return res.status(500).json({ erro: 'Erro interno do servidor' });
      }
    }

    if (req.method === 'PUT') {
      const { id, descricao, categoria, valor, data, fixa } = req.body || {};
      if (!id) {
        return res.status(400).json({ erro: 'ID é obrigatório' });
      }
      if (!uuidValido(id)) return res.status(400).json({ erro: 'ID inválido' });
      if (descricao !== undefined && !textoValido(descricao, 1, 200)) return res.status(400).json({ erro: 'Descrição inválida' });
      if (categoria !== undefined && !categoriaGastoValida(categoria)) return res.status(400).json({ erro: 'Categoria inválida' });
      if (valor !== undefined && !valorValido(valor)) return res.status(400).json({ erro: 'Valor inválido' });
      if (data !== undefined && !dataISOValida(data)) return res.status(400).json({ erro: 'Data inválida' });
      try {
        const result = await query(
          'UPDATE gastos SET descricao = $1, categoria = $2, valor = $3, data = $4, fixa = $5 WHERE id = $6 AND usuario_id = $7 RETURNING id, descricao, categoria, valor, data, fixa, criado_em',
          [descricao ? String(descricao).trim() : descricao, categoria ? String(categoria).trim() : categoria, Number(valor), data, !!fixa, id, usuarioId]
        );
        if (result.rows.length === 0) {
          return res.status(404).json({ erro: 'Gasto não encontrado' });
        }
        return res.status(200).json({ gasto: result.rows[0] });
      } catch (err) {
        console.error('Erro ao atualizar gasto:', err.code || 'INTERNAL');
        return res.status(500).json({ erro: 'Erro interno do servidor' });
      }
    }

    if (req.method === 'DELETE') {
      const { id } = (req.body || {});
      if (!id) {
        return res.status(400).json({ erro: 'ID é obrigatório' });
      }
      if (!uuidValido(id)) return res.status(400).json({ erro: 'ID inválido' });
      try {
        const result = await query(
          'DELETE FROM gastos WHERE id = $1 AND usuario_id = $2 RETURNING id',
          [id, usuarioId]
        );
        if (result.rows.length === 0) {
          return res.status(404).json({ erro: 'Gasto não encontrado' });
        }
        return res.status(200).json({ mensagem: 'Gasto removido' });
      } catch (err) {
        console.error('Erro ao remover gasto:', err.code || 'INTERNAL');
        return res.status(500).json({ erro: 'Erro interno do servidor' });
      }
    }

    return res.status(405).json({ erro: 'Método não permitido' });
  });
}

module.exports = handler;