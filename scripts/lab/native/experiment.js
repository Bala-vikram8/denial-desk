// Optional offline test tooling. No hosted routes, model clients, or production credentials.
import { python } from "pythonia";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { roles } from "../scenarios.js";

const dir = process.cwd();
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const { ledgers, observations } = read("input.json");

async function reconcile() {
  const paths = await python("pathlib");
  const demo = await python("harness2.demo");
  const schedule = await python("harness2.core.schedule");
  const local = join(dir, "experiment");
  const adapter = await demo.DemoAdapter(await paths.Path(local));
  const editor = await demo.DemoProposer(await adapter.spec.channels.proposer);
  for (const { id, entries } of ledgers) {
    const source = await adapter.task_files(id);
    await source.mkdir$({ parents: true, exist_ok: false });
    writeFileSync(
      join(local, "sources", id, "ledger.csv"),
      "amount\n" + entries.join("\n") + "\n",
    );
  }
  // Never pass expected results, OCR, prompts from documents, or holdout files to the editor.
  const outcome = await schedule.run_domain$(
    "accounting",
    ledgers.map((x) => x.id),
    1,
    {
      adapter,
      prop: editor,
      runs_root: await adapter.spec.runs_root,
      library_root: await paths.Path(join(local, "library")),
      modes: ["agg", "seq"],
    },
  );
  assert.equal(await outcome.failed, 0);
  assert.equal(await outcome.done, ledgers.length);
  const amount = (name) => {
    const answer = readFileSync(
      join(local, "executions", name, "answer.txt"),
      "utf8",
    ).trim();
    assert.match(answer, /^Total: \d+\.\d{2}$/);
    return answer.slice(7);
  };
  const totals = ledgers.map(({ id, entries }) => {
    const chosen = (mode) => {
      const tag = mode + "1";
      const selection = read(
        join(
          local,
          "runs",
          "demo-oc-" + tag,
          id,
          "selection",
          tag,
          "selection.json",
        ),
      );
      assert.ok(selection.ok && !selection.fallback);
      assert.equal(selection.task_id, id);
      assert.equal(
        selection.chosen_run_id,
        "demo-oc-" + tag + "/" + id + "/" + (mode === "agg" ? "agg1" : "c1"),
      );
      return amount(selection.chosen_run_id);
    };
    return {
      id,
      entries,
      baseline: amount("demo-oc-agg1/" + id + "/base1"),
      parallel: chosen("agg"),
      sequential: chosen("seq"),
    };
  });
  return { executions: await adapter.execution_count, totals };
}

async function workshop() {
  const profilesModule = await python("app.services.oasis_profile_generator");
  const loggerModule = await python("action_logger");
  const json = await python("json");
  const profiles = [];
  for (const [key, name, question] of roles) {
    const profile = await profilesModule.OasisAgentProfile(
      profiles.length,
      key,
      name,
      "Fictional role in a denial review exercise",
      question,
    );
    const serialized = JSON.parse(
      await json.dumps(await profile.to_reddit_format()),
    );
    assert.equal(serialized.username, key);
    assert.equal(serialized.persona, question);
    profiles.push(serialized);
  }
  const logger = await loggerModule.PlatformActionLogger("reddit", dir);
  await logger.log_round_start(1, 9);
  for (const event of observations) {
    const actor = profiles.find((p) => p.username === event.role);
    await logger.log_action(
      1,
      actor.user_id,
      actor.username,
      "CREATE_POST",
      { content: actor.persona, document: event.id },
      event.state,
      true,
    );
  }
  await logger.log_round_end(1, observations.length);
  const actions = readFileSync(join(dir, "reddit", "actions.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .filter((e) => e.action_type === "CREATE_POST");
  assert.equal(actions.length, observations.length);
  return actions.map((entry, i) => {
    const e = observations[i];
    const [key, name, question] = roles[entry.agent_id];
    assert.equal(entry.action_args.document, e.id);
    assert.equal(entry.agent_name, e.role);
    assert.equal(entry.result, e.state);
    assert.equal(key, e.role);
    assert.equal(entry.action_args.content, question);
    assert.ok(entry.success);
    return { ...e, name, question };
  });
}

try {
  const harness = await reconcile();
  const workshopCases = await workshop();
  writeFileSync("experiment.json", JSON.stringify({ harness, workshopCases }));
} finally {
  python.exit();
}
