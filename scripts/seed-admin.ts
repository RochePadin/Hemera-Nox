import { and, eq, isNull } from "drizzle-orm";
import { auth } from "../src/server/auth";
import { db } from "../src/server/db";
import { account, user } from "../src/server/db/schema";
import { assign } from "../src/server/modules/commerce/access-repository";

export async function assignSeedProfile(
  id: string,
  email: string,
  password: string,
) {
  const credential = and(
    eq(account.providerId, "credential"),
    eq(account.accountId, id),
    eq(account.userId, id),
  );
  const [saved] = await db
    .select({ id: account.id, hash: account.password })
    .from(account)
    .where(credential);
  const hash = saved?.hash;
  if (
    !hash ||
    !(await (await auth().$context).password.verify({ password, hash }))
  )
    throw Error("Seed credential does not match.");
  await db.transaction(async (tx) => {
    // Recheck the identity and verified credential together after hashing outside the lock.
    const [target] = await tx
      .select({ id: user.id })
      .from(user)
      .innerJoin(account, eq(user.id, account.userId))
      .where(
        and(
          eq(user.id, id),
          eq(user.email, email),
          eq(user.role, "ADMIN"),
          eq(user.status, "ACTIVE"),
          isNull(user.adminProfile),
          credential,
          eq(account.id, saved.id),
          eq(account.password, hash),
        ),
      )
      .for("update");
    if (!target) throw Error("Administrator changed during seed.");
    await assign(tx, target.id, "SUPER", "ACTIVE");
  });
}
