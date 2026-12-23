import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-3 py-8">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="text-muted">The page you requested could not be found.</p>
      <Link className="btn" href="/fa">Go home</Link>
    </div>
  );
}
