"use client";

import { Component, Suspense, type ReactNode } from "react";

// A truncated response can reject the streamed quote after the page is usable.
// Limit that failure to the price displays so the controls keep their state.
export class QuoteBoundary extends Component<{
  children: ReactNode;
  fallback: ReactNode;
  unavailable?: ReactNode;
}> {
  state = { interrupted: false };

  static getDerivedStateFromError() {
    return { interrupted: true };
  }

  render() {
    const { children, fallback, unavailable } = this.props;
    if (this.state.interrupted) return unavailable ?? null;
    return <Suspense fallback={fallback}>{children}</Suspense>;
  }
}
