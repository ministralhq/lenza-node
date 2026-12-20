# Lenza para Node.js e TypeScript

SDK oficial da [API do Lenza](https://lenza.com.br/docs): clientes, propostas, contratos, financeiro, assinatura
eletrônica e webhooks. Sem dependências, usa o `fetch` do próprio Node.js (18 ou mais novo) e funciona também no
Bun e no Deno. Tipos completos, gerados da especificação OpenAPI.

```bash
npm install @lenzahq/sdk
```

## Começando

Crie uma chave em **Configurações › API e webhooks** no painel. Use `lz_test_…` enquanto integra e `lz_live_…` em
produção.

```ts
import Lenza from '@lenzahq/sdk';

const lenza = new Lenza(process.env.LENZA_API_KEY!);

const me = await lenza.me();
console.log(me.company.name);

const { data, meta } = await lenza.clients.list({ status: 'active', per_page: 50 });
```

Sem argumento, o SDK lê a chave da variável de ambiente `LENZA_API_KEY`. Em CommonJS:
`const { Lenza } = require('@lenzahq/sdk')`.

## Recursos

| Recurso | Métodos |
| --- | --- |
| `lenza.me()` | A chave em uso: empresa, escopos, teste ou produção |
| `lenza.clients` | `list`, `listAll`, `retrieve`, `create`, `update` |
| `lenza.quotes` | `list`, `listAll`, `retrieve`, `create`, `update`, `duplicate`, `delete`, `send`, `link` |
| `lenza.contracts` | `list`, `listAll`, `retrieve` |
| `lenza.financeEntries` | `list`, `listAll`, `retrieve` |
| `lenza.envelopes` | `list`, `listAll`, `retrieve`, `create`, `download`, `send`, `remind`, `cancel`, `channels`, `downloadAttachment`, `embedUrl`, `auditTrail`, `certificate` (bytes do PDF), `icpFile`, `retrievePayment`, `setPayment`, `removePayment` |
| `lenza.validate()` | Confere um PDF assinado (o arquivo ou só o SHA-256) |
| `lenza.terms` | `list`, `listAll`, `create`, `retrieve`, `update`, `publishVersion`, `listAcceptances`, `listAllAcceptances`, `accept` |
| `lenza.termAcceptances` | `retrieve`, `receipt` |
| `lenza.events` | `list`, `listAll`, `retrieve` |
| `lenza.webhookEndpoints` | `list`, `listAll`, `create`, `delete` |
| `lenza.request()` | Qualquer endpoint, inclusive os mais novos que esta versão |

A referência de cada endpoint, com todos os campos, está em [lenza.com.br/docs/api](https://lenza.com.br/docs/api).

## Criar e enviar uma proposta

```ts
const quote = await lenza.quotes.create({
  client_id: 311,
  title: 'Identidade visual — Estúdio Norte',
  items: [
    { service_id: 27, quantity: 1 }, // nome, unidade e preço vêm do catálogo
    { name: 'Papelaria', quantity: 1, unit_price_cents: 45000 },
  ],
  discount_cents: 25000,
  validity: '2027-01-31',
  payment_terms: '50% na aprovação, 50% na entrega',
});

// Por e-mail, com o PDF e o link para aprovar (escopo quotes:send)...
const sent = await lenza.quotes.send(quote.id);
console.log(sent.status, sent.public_url); // 'sent', 'https://app.lenza.com.br/p/proposta/…'

// ...ou só o link, para mandar pelo seu canal.
const { url } = await lenza.quotes.link(quote.id);
```

Valores em centavos. A proposta nasce em rascunho; a resposta do cliente chega nos webhooks `quote.accepted` ou
`quote.declined` (e `quote.status_changed`, em toda mudança).

Para começar outra parecida, para outro cliente:

```ts
const copy = await lenza.quotes.duplicate(quote.id, { client_id: 412, title: 'Identidade visual — Grupo Atlas' });
const recent = await lenza.quotes.list({ status: 'sent', q: 'identidade', created_since: '2027-01-01' });
```

## Enviar um documento para assinatura

```ts
import Lenza, { fileFromPath } from '@lenzahq/sdk';

const lenza = new Lenza(process.env.LENZA_API_KEY!);

const envelope = await lenza.envelopes.create({
  file: await fileFromPath('./contrato.pdf'),
  name: 'Contrato de prestação de serviços',
  message: 'Oi, Ana! Segue o contrato para assinatura.',
  signers: [
    { name: 'Ana Souza', email: 'ana@estudionorte.example', authentications: ['email_code'] },
  ],
});

console.log(envelope.id, envelope.status);
```

`file` aceita qualquer `Blob` ou `File` (no navegador, o de um `<input type="file">`). O SDK monta o
`multipart/form-data` sozinho, com listas na notação `signers[0][name]`.

Quando todos assinarem, baixe a via assinada (o link vale 10 minutos):

```ts
const download = await lenza.envelopes.download(envelope.id);
const pdf = await fetch(download.url).then((r) => r.arrayBuffer());
```

## Assinatura embutida

Para mostrar a tela de assinatura dentro do seu site, crie o documento com `delivery: 'none'` para quem assina por
lá e, no seu servidor, peça um link de uso único a cada vez que a página carregar:

```ts
const { url } = await lenza.envelopes.embedUrl(envelope.id, envelope.signers[0].id, { expires_in: 300 });
// devolva `url` para a página e use no src do <iframe>
```

O passo a passo está em [lenza.com.br/docs/receitas/assinatura-embutida](https://lenza.com.br/docs/receitas/assinatura-embutida).

## Paginação

`list` devolve uma página (`data` e `meta`). `listAll` percorre todas, buscando a próxima só quando precisa:

```ts
for await (const client of lenza.clients.listAll({ updated_since: '2026-12-01' })) {
  console.log(client.name);
}
```

## Idempotência e novas tentativas

Toda escrita leva um `Idempotency-Key` gerado pelo SDK, e o mesmo valor é reenviado em cada nova tentativa, então
repetir nunca cria nada em dobro. Para que a repetição valha entre execuções do seu programa, passe a sua:

```ts
await lenza.clients.create(
  { name: 'Grupo Atlas', email: 'financeiro@grupoatlas.example' },
  { idempotencyKey: `cliente-${pedido.id}` },
);
```

Falhas de rede, `429` e `5xx` são tentadas de novo até 2 vezes, respeitando o `Retry-After`. Ajuste com
`new Lenza(key, { maxRetries: 4, timeoutMs: 60_000 })` ou por chamada, no último argumento.

## Erros

Toda resposta de erro vira uma exceção com `status`, `code`, `message` (em português, pronta para mostrar),
`errors` (campos, no 422) e `requestId` (mande para o suporte).

```ts
import { ValidationError, RateLimitError, LenzaError } from '@lenzahq/sdk';

try {
  await lenza.clients.create({ name: 'Ana' });
} catch (err) {
  if (err instanceof ValidationError) console.log(err.field('email'));
  else if (err instanceof RateLimitError) console.log(`Tente em ${err.retryAfter} s`);
  else if (err instanceof LenzaError) console.log(err.status, err.code, err.requestId);
  else throw err;
}
```

| Classe | Quando |
| --- | --- |
| `AuthenticationError` | 401: chave ausente, errada, revogada ou vencida |
| `PermissionError` | 403: escopo, permissão, plano, IP ou chave de teste |
| `NotFoundError` | 404 |
| `ConflictError` | 409: chave de idempotência reutilizada ou em andamento |
| `ValidationError` | 422: campos inválidos, em `errors` |
| `RateLimitError` | 429, com `retryAfter` em segundos |
| `ServerError` | 5xx |
| `ConnectionError` | Sem resposta: rede ou tempo esgotado |

## Webhooks

Confira a assinatura com o corpo **cru**, exatamente como chegou:

```ts
import express from 'express';
import { verifyWebhook, WebhookSignatureError } from '@lenzahq/sdk';

const app = express();

app.post('/webhooks/lenza', express.raw({ type: 'application/json' }), (req, res) => {
  try {
    const event = verifyWebhook(req.body, req.get('Lenza-Signature'), process.env.LENZA_WEBHOOK_SECRET!);
    if (event.type === 'envelope.completed') {
      // guarde event.data.object.id e baixe a via assinada
    }
    res.sendStatus(200);
  } catch (err) {
    if (err instanceof WebhookSignatureError) return res.sendStatus(400);
    throw err;
  }
});
```

`verifyWebhook` aceita as duas assinaturas enviadas durante a troca de segredo e recusa entregas com mais de
5 minutos (`{ toleranceSeconds }` muda isso). Nos seus testes, `signWebhook(body, secret)` gera um cabeçalho válido.

## Desenvolvimento

```bash
npm install
npm test           # compila (ESM + CommonJS) e roda os testes com node:test
npm run generate   # atualiza src/types.gen.ts a partir da especificação OpenAPI
```

`npm run generate` lê `https://api.lenza.com.br/v1/openapi.json` (ou o arquivo passado:
`node scripts/generate-types.mjs ./openapi.json`). Um endpoint novo entra no SDK em três passos: o método em
`src/resources.ts`, a linha em `../operations.json` e um teste.

## Licença

MIT
