import assert from "node:assert/strict";
import test from "node:test";
import { ClerkProvider } from "@clerk/react";
import { ConvexProviderWithAuth, ConvexReactClient } from "convex/react";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AccountStorageBoundary } from "../src/components/AccountStorageBoundary";

function renderStorage(isLoading: boolean) {
  const client = new ConvexReactClient("https://example.convex.cloud");
  return renderToStaticMarkup(
    h(
      ClerkProvider,
      {
        publishableKey: "pk_test_" + Buffer.from("example.clerk.accounts.dev$").toString("base64"),
        children: h(
          ConvexProviderWithAuth,
          {
            client,
            useAuth: () => ({
              isLoading,
              isAuthenticated: false,
              fetchAccessToken: async () => null,
            }),
          },
          h(AccountStorageBoundary, {
            loading: "Connecting",
            children: "Private saved scenarios",
          }),
        ),
      },
    ),
  );
}

test("account queries wait for storage authentication", () => {
  assert.equal(renderStorage(true), "Connecting");
});

test("an unverified storage session offers recovery without rendering private content", () => {
  const markup = renderStorage(false);
  assert.match(markup, /Saved scenarios unavailable/);
  assert.match(markup, /Try again/);
  assert.match(markup, /href="\/calculator"/);
  assert.match(markup, /Sign out/);
  assert.doesNotMatch(markup, /Private saved scenarios/);
});
