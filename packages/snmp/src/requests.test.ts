import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  type GetBulkCallback,
  ObjectType,
  RequestFailedError,
  ResponseInvalidCode,
  ResponseInvalidError,
  type Varbind,
} from "net-snmp";
import { requestFailure, walkSubtree } from "./requests.ts";

const root = "1.3.6.1.2.1.2.2.1.1";
const row: Varbind = { oid: `${root}.1`, type: ObjectType.Integer, value: 1 };

test("community mismatch errors expose only the safe status and code", () => {
  const community = randomUUID();
  const raw = new ResponseInvalidError(
    `Community '${community}' in response`,
    ResponseInvalidCode.ECommunityNoMatch,
  );
  const error = requestFailure(raw, "v2c");
  assert.equal(error.code, "response");
  assert.equal(error.message, "response");
  assert.equal(error.transportStatus, "unknown");
  assert.equal(error.authenticationStatus, "not_applicable");
  assert.equal(error.cause, undefined);
  assert.ok(!String(error.stack).includes(community));
  assert.ok(!JSON.stringify(error).includes(community));
});

test("a mismatched version is an unconfirmed response and an accepted PDU error proves reachability", () => {
  const mismatch = requestFailure(
    new ResponseInvalidError("wrong version", ResponseInvalidCode.EVersionNoMatch),
    "v2c",
  );
  assert.equal(mismatch.transportStatus, "unknown");
  assert.equal(mismatch.code, "response");
  assert.equal(mismatch.authenticationStatus, "not_applicable");
  const denied = requestFailure(new RequestFailedError("NoAccess", 6), "v2c");
  assert.equal(denied.code, "response");
  assert.equal(denied.transportStatus, "reachable");
  assert.equal(denied.authenticationStatus, "not_applicable");
});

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
