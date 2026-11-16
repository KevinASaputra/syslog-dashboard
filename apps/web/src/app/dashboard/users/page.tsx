import { redirect } from "next/navigation";
import { PasswordInput } from "@/components/ui/password-input";
import { Reveal } from "@/components/ui/reveal";
import { requireUser } from "@/lib/auth/require-permission";
import { getPool } from "@/lib/db";
import { createUser, resetUserPassword, updateUser } from "./actions";

interface UserRow {
  id: string;
  username: string;
  role: "admin" | "operator" | "viewer";
  active: boolean;
  created_at: string;
}

const inputClass =
  "mt-2 block min-h-11 w-full rounded-xl border border-[#d8d9cf] bg-[#fffef8] px-4 py-2.5 text-sm text-[#20251e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]";
const buttonClass =
  "min-h-11 rounded-full bg-[#20251e] px-5 text-sm font-medium text-white transition duration-200 hover:-translate-y-0.5 hover:bg-[#414b39] active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]";

export default async function UsersPage() {
  const actor = await requireUser();
  if (actor.role !== "admin") redirect("/dashboard");
  const { rows } = await getPool().query(
    "SELECT id,username,role,active,created_at FROM users ORDER BY created_at,id LIMIT 100",
  );
  const users = rows as UserRow[];
  return (
    <section>
      <Reveal>
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#71875d]">
            Access control
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-[#20251e]">User management</h1>
          <p className="mt-2 text-sm text-[#6e7268]">
            Admin accounts can manage operators, viewers, and other admins.
          </p>
        </header>
      </Reveal>
      <Reveal delay={0.08}>
        <form
          action={createUser}
          className="mt-6 grid gap-4 rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)] sm:grid-cols-2 xl:grid-cols-[1fr_1fr_12rem_auto]"
        >
          <label className="text-sm text-[#52574d]">
            Username
            <input
              className={inputClass}
              name="username"
              required
              minLength={3}
              maxLength={80}
              pattern="[a-zA-Z0-9._-]+"
              autoComplete="off"
            />
          </label>
          <div>
            <label htmlFor="new-user-password" className="text-sm text-[#52574d]">
              Temporary password
            </label>
            <PasswordInput
              id="new-user-password"
              className={inputClass}
              name="password"
              required
              minLength={12}
              maxLength={1024}
              autoComplete="new-password"
            />
          </div>
          <label className="text-sm text-[#52574d]">
            Role
            <select className={inputClass} name="role" defaultValue="viewer">
              <option value="viewer">Viewer</option>
              <option value="operator">Operator</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <button className={`${buttonClass} self-end`} type="submit">
            Create user
          </button>
        </form>
      </Reveal>
      <Reveal delay={0.14}>
        <div className="mt-5 overflow-x-auto rounded-3xl border border-[#deded3] bg-[#fffef8]/90 p-5 shadow-[0_18px_48px_rgb(41_45_32_/_7%)]">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="text-xs uppercase text-[#85877d]">
              <tr>
                <th className="py-3">Username</th>
                <th>Role</th>
                <th>Status</th>
                <th>Created</th>
                <th>Update access</th>
                <th>Reset password</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr
                  key={user.id}
                  className="border-t border-[#e4e3da] transition-colors hover:bg-[#f7f7f0]"
                >
                  <td className="py-4 font-medium text-[#20251e]">
                    {user.username}
                    {user.id === actor.id ? " (you)" : ""}
                  </td>
                  <td className="capitalize text-[#52574d]">{user.role}</td>
                  <td>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs ${user.active ? "bg-[#e6eddf] text-[#527345]" : "bg-[#f4e7e2] text-[#a65345]"}`}
                    >
                      {user.active ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td className="text-[#6e7268]">
                    {new Date(user.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    <form action={updateUser} className="flex items-center gap-2">
                      <input type="hidden" name="userId" value={user.id} />
                      <select
                        aria-label={`Role for ${user.username}`}
                        className={`${inputClass} mt-0 max-w-32`}
                        name="role"
                        defaultValue={user.role}
                      >
                        <option value="viewer">Viewer</option>
                        <option value="operator">Operator</option>
                        <option value="admin">Admin</option>
                      </select>
                      <select
                        aria-label={`Status for ${user.username}`}
                        className={`${inputClass} mt-0 max-w-28`}
                        name="active"
                        defaultValue={String(user.active)}
                      >
                        <option value="true">Active</option>
                        <option value="false">Disabled</option>
                      </select>
                      <button className={`${buttonClass} px-3 text-xs`} type="submit">
                        Save
                      </button>
                    </form>
                  </td>
                  <td>
                    <form action={resetUserPassword} className="flex min-w-64 items-center gap-2">
                      <input type="hidden" name="userId" value={user.id} />
                      <PasswordInput
                        aria-label={`New password for ${user.username}`}
                        className={`${inputClass} mt-0`}
                        name="password"
                        required
                        minLength={12}
                        maxLength={1024}
                        autoComplete="new-password"
                      />
                      <button className={`${buttonClass} px-3 text-xs`} type="submit">
                        Reset
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {users.length === 100 ? (
            <p className="mt-3 text-xs text-[#85877d]">Showing first 100 users.</p>
          ) : null}
        </div>
      </Reveal>
    </section>
  );
}
