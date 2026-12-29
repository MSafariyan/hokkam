export function assertIdentityConfig(env: NodeJS.ProcessEnv) {
  const flag = env.DEV_IDENTITY_BYPASS;
  if (flag !== undefined && flag !== "" && flag !== "false" && flag !== "0") {
    throw new Error("Identity bypass is disabled");
  }
}
