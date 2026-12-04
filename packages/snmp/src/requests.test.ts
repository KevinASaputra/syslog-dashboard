import assert from "node:assert/strict";
import { test } from "node:test";
import { type GetBulkCallback, ObjectType, type Varbind } from "net-snmp";
import { walkSubtree } from "./requests.ts";

const root = "1.3.6.1.2.1.2.2.1.1";
const row: Varbind = { oid: `${root}.1`, type: ObjectType.Integer, value: 1 };

function pages(...responses: Varbind[][]) {
  return {
    getBulk(
      _oids: string[],
      _nonRepeaters: number,
      _repetitions: number,
      callback: GetBulkCallback,
    ) {
      const response = responses.shift();
      assert.ok(response, "unexpected GETBULK request");
      callback(null, [response]);
      return this;
    },
  } as Pick<import("net-snmp").Session, "getBulk">;
}

test("EndOfMibView closes a complete walk without creating inventory rows", async () => {
  const observed: Varbind[] = [];
  const state = await walkSubtree(
    pages([row, { oid: row.oid, type: ObjectType.EndOfMibView }]),
    root,
    new AbortController().signal,
    (value) => observed.push(value),
  );
  assert.equal(state, "complete");
  assert.deepEqual(observed, [row]);
});

test("NoSuchObject is unsupported at the root and NoSuchInstance after rows is incomplete", async () => {
  const signal = new AbortController().signal;
  assert.equal(
    await walkSubtree(
      pages([{ oid: root, type: ObjectType.NoSuchObject }]),
      root,
      signal,
      assert.fail,
    ),
    "unsupported",
  );
  const observed: Varbind[] = [];
  await assert.rejects(
    walkSubtree(
      pages([row], [{ oid: row.oid, type: ObjectType.NoSuchInstance }]),
      root,
      signal,
      (value) => observed.push(value),
    ),
    { code: "walk_incomplete" },
  );
  assert.deepEqual(observed, [row]);
  await assert.rejects(walkSubtree(pages([]), root, signal, assert.fail), {
    code: "walk_incomplete",
  });
});
