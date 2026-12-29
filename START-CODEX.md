# First prompt to Codex
Copy the following into a Codex session opened at the repository root:

```text
Read AGENTS.md, README.md, docs/index.md and harness/WORKFLOW.md. Run npm ci, npm run verify and npm run task:next. Select F00 only. Read its task specification and the relevant architecture docs. Inspect the repository; create a durable execution plan from the template. Implement the task, run actual checks, review the diff, and record evidence, unresolved risks and status. Do not mark unrelated tasks done. Do not approve pending product decisions yourself. Do not commit, push, deploy or use production secrets without my authorization. Finish with the next eligible task and blockers.
```

For subsequent sessions: `Read AGENTS.md, run npm run task:next, execute the next eligible task using harness/WORKFLOW.md. Stop at an owner gate; report evidence.`

Owner decisions: inspect `harness/decisions.json`; after explicit approval update the decision status, resolution, source and the affected normative docs/config/tests in the same change. A choice described as proposed is not approval.
