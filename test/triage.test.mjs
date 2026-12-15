import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createTriageServer } from "../server.mjs";

let server;
let baseUrl;

before(async () => {
  server = createTriageServer(); // реальный имитатор из mock-ai.mjs, таймаут 300 мс
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

async function triage(body) {
  const response = await fetch(`${baseUrl}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

const MANUAL = { status: "manual_review", topic: null, draft: null };

test("корректная заявка → ready с темой и черновиком", async () => {
  const { status, body } = await triage({ text: "Какая цена у тарифа?" });
  assert.equal(status, 200);
  assert.equal(body.status, "ready");
  assert.equal(body.topic, "pricing");
  assert.ok(body.draft.trim().length > 0);
});

for (const [name, payload] of [
  ["пустая строка", { text: "" }],
  ["только пробелы", { text: "   \n" }],
  ["нет поля text", {}],
  ["text не строка", { text: 42 }],
  ["тело null", "null"],
  ["битый JSON", "{text:"],
]) {
  test(`некорректный ввод (${name}) → 400 invalid_input`, async () => {
    const { status, body } = await triage(payload);
    assert.equal(status, 400);
    assert.deepEqual(body, { status: "invalid_input" });
  });
}

for (const tag of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`сбой модели ${tag} → manual_review`, async () => {
    const { status, body } = await triage({ text: `Где мой заказ ${tag}` });
    assert.equal(status, 200);
    assert.deepEqual(body, MANUAL);
  });
}

test("таймаут модели → manual_review не позже чем через ~300 мс", async () => {
  const started = performance.now();
  const { status, body } = await triage({ text: "Доставка [timeout]" });
  const elapsed = performance.now() - started;
  assert.equal(status, 200);
  assert.deepEqual(body, MANUAL);
  assert.ok(elapsed < 1000, `ответ пришёл за ${Math.round(elapsed)} мс, имитатор висит 1200 мс`);
});
