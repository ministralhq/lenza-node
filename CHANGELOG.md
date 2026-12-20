# Changelog

As versões seguem o [versionamento semântico](https://semver.org/lang/pt-BR/): uma versão menor (1.1, 1.2…) só
acrescenta; nada do que já funcionava muda de jeito.

## 1.1.0

Propostas (orçamentos) pela API: criar, gerenciar e mandar para o cliente.

### Novo

- `lenza.quotes.create()`: cria a proposta em rascunho, com itens do catálogo (`service_id`) ou livres (`name` +
  `unit_price_cents`), desconto em centavos ou porcentagem, validade, condições de pagamento e prazo. Aceita
  `template_id` (modelo de proposta) e `client` para criar o cliente junto.
- `lenza.quotes.update()`: muda só os campos enviados; `items` troca a lista inteira. Com `status` registra a resposta dada
  fora do link (aprovada por telefone, por exemplo).
- `lenza.quotes.duplicate(id, { client_id, title, validity })`: o "Criar a partir desta" do painel, um rascunho novo com os itens, valores e condições da original.
- `lenza.quotes.send()`: manda por e-mail com o PDF e o link para aprovar; com `to`, é um envio de teste.
- `lenza.quotes.link()`: o link público, para mandar pelo seu canal.
- `lenza.quotes.delete()`: manda para a lixeira do painel (é assim que se arquiva uma proposta).
- Filtros novos na lista: `lenza.quotes.list({ q, created_since, created_until })`.
- Tipos dos campos novos (`QuoteInput`, `QuoteUpdateInput`, `QuoteDuplicateInput`, `QuoteSendInput`, `QuoteLink`).

### Escopos da chave

- `quotes:read` lê, `quotes:write` cria, altera, duplica e exclui, `quotes:send` envia e gera o link.

### Webhooks

- Eventos novos: `quote.sent`, `quote.accepted`, `quote.declined` e `quote.deleted`. `quote.created` agora chega com
  os itens e o total já gravados. `quote.status_changed` continua chegando em toda mudança de situação.

## 1.0.0

Primeira versão: clientes, propostas (leitura), contratos, financeiro, assinatura eletrônica (envelopes, canais,
anexos, assinatura embutida, validação, trilha, certificado, via ICP-Brasil e cobrança), termos de aceite, eventos,
webhooks (com a conferência da assinatura) e `request()` para qualquer endpoint.
