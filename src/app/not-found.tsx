import Link from "next/link";
export default function NotFound() {
  return (
    <main id="main" className="wrap section">
      <h1>Page not found</h1>
      <p>This page may have moved.</p>
      <Link href="/">Go to home</Link>
    </main>
  );
}
