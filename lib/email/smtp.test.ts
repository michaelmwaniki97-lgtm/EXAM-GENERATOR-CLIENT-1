import assert from "node:assert/strict";
import { createServer } from "node:net";
import test from "node:test";
import { getSmtpConfigForEnvironment, sendPasswordResetEmail, validatedPasswordResetRecipient } from "./smtp.ts";

test("production SMTP configuration requires TLS and refuses insecure overrides", () => {
  const base = { NODE_ENV: "production", AUTH_EMAIL_FROM: "Exam Generator <no-reply@example.test>" };
  assert.equal(getSmtpConfigForEnvironment({ ...base, SMTP_URL: "smtp://localhost:2525" }).requireTls, true);
  assert.equal(getSmtpConfigForEnvironment({ ...base, SMTP_URL: "smtps://localhost:465" }).requireTls, false);
  assert.throws(() => getSmtpConfigForEnvironment({ ...base, SMTP_URL: "smtp://localhost:2525?ignoreTLS=true" }), /cannot disable TLS/);
  assert.throws(() => getSmtpConfigForEnvironment({ ...base, SMTP_URL: "smtp://localhost:2525?tls.rejectUnauthorized=false" }), /cannot disable TLS/);
});

test("password resets accept one ordinary mailbox and reject bounded malformed address lists", () => {
  assert.equal(validatedPasswordResetRecipient(" teacher+class@example.test "), "teacher+class@example.test");
  for (const value of [
    "teacher@example.test, other@example.test",
    "Teacher <teacher@example.test>",
    "teacher(comment)@example.test",
    "teacher@example.test;other@example.test",
    "teacher..alias@example.test",
    "teacher@exa..test",
    "teacher@example.test\r\nBcc:other@example.test",
  ]) assert.throws(() => validatedPasswordResetRecipient(value), /one valid email address/);
});

test("password reset delivers exactly one recipient through a local fake SMTP server", async () => {
  const recipients: string[] = [];
  const server = createServer((socket) => {
    socket.write("220 local.test ESMTP\r\n");
    let buffer = "";
    let inData = false;
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let end: number;
      while ((end = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (inData) {
          if (line === ".") { inData = false; socket.write("250 queued locally\r\n"); }
          continue;
        }
        if (/^(EHLO|HELO)\b/i.test(line)) socket.write("250-local.test\r\n250 PIPELINING\r\n");
        else if (/^RCPT TO:/i.test(line)) { recipients.push(line); socket.write("250 accepted\r\n"); }
        else if (/^DATA$/i.test(line)) { inData = true; socket.write("354 End data with <CR><LF>.<CR><LF>\r\n"); }
        else if (/^QUIT$/i.test(line)) { socket.write("221 goodbye\r\n"); socket.end(); }
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const previous = Object.fromEntries(["SMTP_URL", "AUTH_EMAIL_FROM", "BETTER_AUTH_URL", "NODE_ENV"].map((key) => [key, process.env[key]]));
  try {
    process.env.SMTP_URL = `smtp://127.0.0.1:${address.port}`;
    process.env.AUTH_EMAIL_FROM = "Exam Generator <no-reply@example.test>";
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    await assert.rejects(
      sendPasswordResetEmail({ to: "teacher@example.test, other@example.test", resetUrl: "http://localhost:3000/reset-password?token=test" }),
      /one valid email address/,
    );
    assert.equal(recipients.length, 0);
    await sendPasswordResetEmail({ to: "teacher@example.test", resetUrl: "http://localhost:3000/reset-password?token=test" });
    assert.equal(recipients.length, 1);
    assert.match(recipients[0], /teacher@example\.test/i);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
