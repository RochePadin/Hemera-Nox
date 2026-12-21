# Share stock writes and keep transaction control with the caller

Adjustments, sales and reversals all need the balance and its [stock movement](../../GLOSSARY.md#inventory) to agree. Sharing only the ledger insert would leave each caller responsible for pairing it with the correct balance change.

The [inventory module](../Architecture.md#stock-movements) writes both in the caller's transaction. Checkout must lock stock before a coupon, while cancellation locks the order before restoring stock. Each workflow keeps control of lock order so a later failure rolls back stock, history and the rest of the operation together.
