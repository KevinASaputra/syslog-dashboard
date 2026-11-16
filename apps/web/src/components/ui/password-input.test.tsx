import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PasswordInput } from "./password-input";

test("password input starts hidden and exposes an accessible toggle", () => {
  const markup = renderToStaticMarkup(<PasswordInput name="password" value="secret" readOnly />);
  expect(markup).toContain('type="password"');
  expect(markup).toContain('aria-label="Show password"');
  expect(markup).toContain('value="secret"');
});
