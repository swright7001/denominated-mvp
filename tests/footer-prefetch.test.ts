import assert from "node:assert/strict";
import test from "node:test";
import { Children, isValidElement, type ReactNode } from "react";
import Link from "next/link";
import { Footer } from "../src/components/Footer";

type FooterElementProps = {
  children?: ReactNode;
  href?: string;
  prefetch?: boolean;
};

test("footer links do not prefetch every destination on scroll", () => {
  const destinations = new Set<string>();

  function visit(node: ReactNode) {
    if (!isValidElement<FooterElementProps>(node)) return;
    if (node.type === Link) {
      const { href, prefetch } = node.props;
      assert.ok(href);
      assert.equal(prefetch, false, href);
      destinations.add(href);
    }
    Children.forEach(node.props.children, visit);
  }

  visit(Footer());
  assert.equal(destinations.size, 14);
});
