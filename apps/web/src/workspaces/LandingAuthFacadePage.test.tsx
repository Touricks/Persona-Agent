// Landing/Auth page render tests for real register/login form fields and removed facade-only copy.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { LandingAuthFacadePage } from "./LandingAuthFacadePage";

test("renders email, password, and confirm-password fields for sign up", () => {
  const html = renderToStaticMarkup(<LandingAuthFacadePage />);

  expect(html).toContain('id="landing-auth-email"');
  expect(html).toContain('id="landing-auth-password"');
  expect(html).toContain('id="landing-auth-confirm-password"');
  expect(html).toContain("Create account");
});

test("does not render the removed magic-link copy or demo error simulator", () => {
  const html = renderToStaticMarkup(<LandingAuthFacadePage />);

  expect(html).not.toContain("secure sign-in link");
  expect(html).not.toContain("Simulate error");
  expect(html).not.toContain("Sign-in is not connected");
});

test("disables the Google button as a coming-soon affordance", () => {
  const html = renderToStaticMarkup(<LandingAuthFacadePage />);

  expect(html).toContain("Continue with Google (coming soon)");
  // The submit button's disabled prop is false on first render, so a bare `disabled` attribute
  // can only come from the always-disabled Google button.
  expect(html).toContain("disabled");
});

test("renders the PersonaHub wordmark with no Observatory badge", () => {
  const html = renderToStaticMarkup(<LandingAuthFacadePage />);

  expect(html).toContain("PersonaHub");
  expect(html).not.toContain("Observatory");
  expect(html).not.toContain("PersonaMemory");
});
