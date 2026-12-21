import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import "@fontsource-variable/cormorant-garamond";
import "@fontsource-variable/cormorant-garamond/wght-italic.css";
import "@fontsource-variable/dm-sans";
import "./globals.css";
import "./catalog.css";
import "./commerce.css";
import { Shopping, CartLink, CartNotice } from "@/features/commerce/cart";
import { currentActor } from "@/server/auth";
import { SignOut } from "@/features/auth/forms";
import { Icon } from "@/components/icon";
import { PageTransitions } from "@/components/page-transitions";

export const metadata: Metadata = {
  title: {
    default: "Hemera Nox · Fragrance Beyond Time.",
    template: "%s · Hemera Nox",
  },
  description:
    "An independent fragrance house in the Philippines, from first light to midnight.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await currentActor(await headers());
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body id="top">
        <Shopping key={actor?.id ?? "guest"}>
          <a className="sr-only focus:not-sr-only" href="#main">
            Skip to content
          </a>
          <header className="masthead">
            <Link
              href="/"
              className="brand flex items-center gap-3"
              aria-label="Hemera Nox home"
            >
              <svg
                viewBox="0 0 48 48"
                width="40"
                height="40"
                fill="none"
                stroke="currentColor"
                aria-hidden="true"
              >
                <circle cx="24" cy="24" r="16" />
                <path d="M24 1v46M1 24h46M8 8l32 32M8 40L40 8" />
                <circle cx="24" cy="24" r="11" fill="var(--color-ink)" />
                <path
                  d="M24 13a11 11 0 0 0 0 22q-12-11 0-22"
                  fill="currentColor"
                />
              </svg>
              <span>Hemera Nox</span>
            </Link>
            <nav aria-label="Main">
              <Link href="/fragrances">Shop</Link>
              <Link href="/finder" aria-label="Fragrance Finder">
                Finder
              </Link>
              {actor?.role === "CUSTOMER" && (
                <Link
                  className="icon-link"
                  href="/wishlist"
                  aria-label="Wishlist"
                  title="Wishlist"
                >
                  <Icon name="heart" />
                </Link>
              )}
              {actor?.status === "ACTIVE" ? (
                <>
                  {actor.role === "ADMIN" ? (
                    <Link href="/admin">Admin</Link>
                  ) : (
                    <Link
                      href="/account"
                      className="icon-link"
                      aria-label="Account"
                      title="Account"
                    >
                      <Icon name="user" />
                    </Link>
                  )}
                  <SignOut />
                </>
              ) : (
                <Link
                  href="/sign-in"
                  className="icon-link"
                  aria-label="Sign in"
                  title="Sign in"
                >
                  <Icon name="user" />
                </Link>
              )}
              {actor?.role !== "ADMIN" && <CartLink />}
            </nav>
          </header>
          <main id="main">
            <div className="content">
              <CartNotice />
              {children}
            </div>
            <div className="poster" aria-hidden="true" />
          </main>
          <footer>
            <em>Fragrance Beyond Time.</em>
            <PageTransitions />
            <span>Manila, Philippines · ₱ PHP</span>
            <a
              className="icon-link"
              href="#top"
              aria-label="Back to top"
              title="Back to top"
            >
              <Icon name="up" />
            </a>
          </footer>
        </Shopping>
      </body>
    </html>
  );
}
