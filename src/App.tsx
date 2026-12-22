import { Component, type ReactNode } from "react";
import { NotchWindow } from "./components/notch/NotchWindow";
import { appError } from "./services/windowService";

function describe(error: unknown): string {
  if (error instanceof Error) {
    const where = error.stack?.split("\n").slice(1, 3).map((l) => l.trim()).join(" | ") ?? "";
    return `${error.name}: ${error.message} ${where}`;
  }
  return String(error);
}

window.addEventListener("error", (e) => appError("error", describe(e.error ?? e.message)));
window.addEventListener("unhandledrejection", (e) => appError("unhandled rejection", describe(e.reason)));

/**
 * A rendering error would otherwise unmount everything and leave an empty,
 * invisible window. Log it and start the notch again instead.
 */
class ErrorBoundary extends Component<{ children: ReactNode }, { failures: number }> {
  state = { failures: 0 };
  private lastFailure = 0;

  render() {
    return <Restart onError={() => this.restart()} key={this.state.failures}>{this.props.children}</Restart>;
  }

  restart() {
    // Don't spin if it fails again straight away.
    const now = Date.now();
    const delay = now - this.lastFailure < 2000 ? 2000 : 0;
    this.lastFailure = now;
    window.setTimeout(() => this.setState((s) => ({ failures: s.failures + 1 })), delay);
  }
}

/** Catches for its subtree and asks the parent to remount it. */
class Restart extends Component<{ children: ReactNode; onError(): void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: { componentStack?: string | null }) {
    const component = info.componentStack?.trim().split("\n")[0]?.trim() ?? "";
    appError("ui crashed", `${describe(error)} in ${component}`);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <NotchWindow />
    </ErrorBoundary>
  );
}
