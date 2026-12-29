import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

function probe(service, ...args) {
  return execFileSync("docker", ["compose", "exec", "-T", service, ...args], {
    encoding: "utf8",
  }).trim();
}

assert.equal(
  probe("postgres", "psql", "-U", "hokkam", "-d", "hokkam", "-Atc", "SELECT 1"),
  "1",
);
assert.equal(probe("redis", "redis-cli", "ping"), "PONG");
console.log("PostgreSQL SELECT 1 and Redis PING passed.");
