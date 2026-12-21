import Link from "next/link";
import { AccessForm } from "@/features/auth/forms";

export const metadata = { title: "Create an account" };

export default async function Register({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="compact">Create an account.</h1>
      <AccessForm join next={next} />
      <p>
        Already registered?{" "}
        <Link
          className="underline underline-offset-4"
          href={{ pathname: "/sign-in", query: { next } }}
        >
          Sign in
        </Link>
      </p>
    </>
  );
}
