import { AsyncLocalStorage } from "node:async_hooks";

// login-zju has no logger option. Suppress its raw authentication and request
// logs only inside this async context; concurrent application diagnostics remain.
const quiet = new AsyncLocalStorage<boolean>();
const installed = new WeakSet<object>();
type LogTarget = Pick<Console, "log" | "info" | "warn" | "error" | "debug" | "dir" | "trace">;
export function installZjuLogFilter(target: LogTarget = console) {
  if (installed.has(target)) return;
  installed.add(target);
  for (const name of ["log", "info", "warn", "error", "debug", "dir", "trace"] as const) {
    const original = target[name].bind(target);
    target[name] = (...args: unknown[]) => { if (!quiet.getStore()) original(...args); };
  }
}
export function withQuietZjuLogs<T>(operation: () => T): T {
  installZjuLogFilter();
  return quiet.run(true, operation);
}
export function quietZjuClient<T extends object>(client: T): T {
  return new Proxy(client, { get(target, key) {
    const value = Reflect.get(target, key, target);
    return typeof value === "function" ? (...args: unknown[]) => withQuietZjuLogs(() => Reflect.apply(value, target, args)) : value;
  } });
}
