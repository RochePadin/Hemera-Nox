# Finish guest cart edits before sign-in

When a new guest adds two bottles in quick succession, both requests can reach the server before the browser receives a cart cookie. Each can create a different cart. Both requests succeed, yet the browser keeps only one cookie for reload and merge. A lock on either cart cannot protect the other.

Accept both adds and [send them in order](../Architecture.md#cart-edits) within the tab. Sign-in and registration wait for pending writes so the guest’s confirmed lines can merge once. Keeping unsent edits in memory for one owner means a reload can lose a waiting add, but prevents replaying it under a different account.
