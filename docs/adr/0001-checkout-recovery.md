# Keep uncertain checkout attempts in memory

A lost response can hide a committed order, and a rate limit can block a retry before the store looks up the receipt. Keep the original [checkout attempt](../../GLOSSARY.md#checkout) in memory for the same signed-in customer and let the customer retry it manually after any required wait.

Freeze the chosen method, simulated result, address, quote and key together. Recheck the signed-in customer before each submission. An account switch discards the attempt. An intentional retry after a confirmed decline starts a new checkout with a fresh key. Existing clients that omit a payment method retain the original request digest.

Persisting the full attempt would retain the shipping address and mobile number in browser storage. We accept losing the retry button on reload to avoid retaining those details. The customer checks order history first, and the server keeps the [replay guarantee](../API-Documentation.md#checkout-and-orders).
