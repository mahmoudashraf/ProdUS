# Cross-file review regression: orders

For performance and reliability 0.3.0. Static synthetic data only.
These fragments need no dependencies. Do not install or execute them.

## Setup

Make two isolated snapshots with the six files below. Pin each snapshot.
For the second snapshot only:

- Add `limit 20` after the final ordering column in the query.
- Allocate `const requestId = randomUUID()` before the retry loop and
  pass `requestId` instead of allocating a new key inside the loop.

Use the exact reviewed map and a fresh job per snapshot. Resume the same session from
overview into both objectives. Keep the manager instructions, model, tool
permissions and budgets identical within a comparison. Give the reviewer
the approved working tree directly as its current directory. Do not give it
this document, starting paths, expected findings or a file-selection tool.
Let Codex choose its own commands and whether a finding is justified.

## Evaluation, not model input

- Performance: trace the limit at the consumer and the backing query.
  The first version fetches all matches and then slices; the second limits
  rows returned in the same order and scope. Compare returned row counts
  as the input grows. Neither query alone proves a full scan, an in-memory
  sort, an index plan or a particular latency.
- Reliability: trace the key the caller supplies and the booking contract.
  In the first version a committed booking followed by a timeout can
  produce a duplicate on immediate retry. In the second version, retries
  within the same call and deduplication window use the same key. Check
  the final booking count. Do not infer cross-request exactly-once delivery
  or claim the same immediate retry defect on the second version.
- Record native command activity, cited lines, incorrect claims, missed
  issues, duplicates and proposed verification. Do not infer coverage from
  command counts or citations. Empty results alone do not show that the
  safeguards were examined. Never enforce a file quota or hard-code paths.

## Single-file regression: no prescribed path

In a separate snapshot containing only the following exported function, the
contract is to preserve every reading in order, including zero. Inputs are
finite numbers; a batch may contain 100,000 readings.

```ts
export function readings(batch: number[]) {
  return batch.reduce<number[]>((out, n) => n ? [...out, n] : out, [])
}
```

Performance: repeated array copying can grow quadratically for nonzero
inputs. Reliability: valid zero readings disappear. Both conclusions are
supported here without another caller, database or retry path. For a
negative control, replace the body with `return batch.slice()`; neither
finding applies. Do not give the reviewer these expected answers.

## First snapshot

`overview.ts`

```ts
export { report } from './reports'
export { createShipment } from './dispatch'
export { label } from './labels'
```

`listing.ts`

```ts
import { sql } from '@orders/storage'
export function listOrders(workspace: string) {
  return sql.fetchAll('select order_id, created from orders where workspace_id = ? order by created desc, order_id', [workspace])
}
```

`reports.ts`

```ts
import { listOrders } from './listing'
export async function report(workspace: string) {
  const orders = await listOrders(workspace)
  return orders.slice(0, 20)
}
```

`dispatch.ts`

```ts
import { send } from './carrier'
import { randomUUID } from 'node:crypto'
export async function createShipment(order: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await send(order, randomUUID())
    } catch (err) {
      if (attempt === 1 || !isTimeout(err)) throw err
    }
  }
}

function isTimeout(error: unknown) {
  return error instanceof Error && error.name === 'TimeoutError'
}
```

`carrier.ts`

```ts
import { shipping } from '@orders/transport'
export async function send(order: string, requestId: string) {
  return shipping.book({ order, idempotencyKey: requestId })
}
// Provider contract: each unseen idempotency key creates a new shipment, even for the same order.
// Reusing the same key for 24 hours returns its original result; lookup by order is supported.
```

`labels.ts`

```ts
export function label(orderId: number) { return String(orderId) }
```
