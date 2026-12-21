import Link from "next/link";
import { AccountStatus, UserRole } from "@prisma/client";
import { dashboardUser } from "@/lib/authorization";
import { queryValue, type Query } from "@/lib/trade";
import { adminUsers } from "@/modules/admin/users";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const actor = await dashboardUser("ADMIN"),
    query = await searchParams;
  const { users, total, page, pageSize } = await adminUsers(actor, query);
  const filters = {
    q: queryValue(query, "q"),
    role: queryValue(query, "role"),
    status: queryValue(query, "status"),
  };
  const link = (page: number) =>
    `/admin/users?${new URLSearchParams({ ...filters, page: String(page), pageSize: String(pageSize) })}`;
  return (
    <main className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">Users</h1>
      <form method="get" className="panel flex flex-wrap items-end gap-3">
        <label className="grid gap-1">
          Name, email or phone
          <input
            className="rounded border p-2"
            name="q"
            defaultValue={filters.q}
          />
        </label>
        <label className="grid gap-1">
          Role
          <select
            name="role"
            className="rounded border p-2"
            defaultValue={filters.role}
          >
            <option value="">All roles</option>
            {Object.values(UserRole).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Status
          <select
            name="status"
            className="rounded border p-2"
            defaultValue={filters.status}
          >
            <option value="">All statuses</option>
            {Object.values(AccountStatus).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <button className="button button-outline">Filter</button>
      </form>
      {users.length === 0 && <p className="panel">No matching accounts.</p>}
      {users.map((user) => (
        <article key={user.id} className="panel">
          <Link className="underline" href={`/admin/users/${user.id}`}>
            {user.name}
          </Link>
          <p className="break-words">
            {user.email} · {user.role} · {user.status}
          </p>
        </article>
      ))}
      <nav aria-label="User pages" className="flex gap-3">
        {page > 1 && <Link href={link(page - 1)}>Previous</Link>}
        {page * pageSize < total && <Link href={link(page + 1)}>Next</Link>}
      </nav>
    </main>
  );
}
