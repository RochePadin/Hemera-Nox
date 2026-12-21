import Link from "next/link";
import { AccessForm } from "@/features/auth/forms";

export const metadata = { title: "Sign in" };

export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="compact">Welcome back.</h1>
      <AccessForm next={next} />
      <p>
        New to Hemera Nox?{" "}
        <Link
          className="underline underline-offset-4"
          href={{ pathname: "/register", query: { next } }}
        >
          Create an account
        </Link>
      </p>
    </>
  );
}
