import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { openIdentityDatabase } from "@hokkam/database";
export function isolatedDatabase() {
  const compose = (...args: string[]) =>
    execFileSync("docker", ["compose", ...args], {
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  const port = compose("port", "postgres", "5432").match(
    /^127\.0\.0\.1:(\d+)$/,
  )?.[1];
  if (!port) throw new Error("Expected loopback Compose database");
  const name = "test_" + randomUUID().replaceAll("-", "");
  const admin = (...args: string[]) =>
    compose("exec", "-T", "postgres", ...args);
  const query = (sql: string) =>
    admin("psql", "-U", "hokkam", "-d", name, "-Atc", sql);
  const url = `postgres://hokkam:local-only@127.0.0.1:${port}/${name}`;
  return {
    url,
    query,
    connect: () => openIdentityDatabase(url),
    create: () => admin("createdb", "-U", "hokkam", name),
  };
}
