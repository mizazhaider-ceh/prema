import { Component, type ReactNode } from "react";

/** Keeps one broken widget or diagram from breaking the whole page. */
export class ErrorBoundary extends Component<{ children: ReactNode; label: string; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (this.state.error) {
      return (
        <div className="fallback-card" role="note">
          <strong>{this.props.label} could not load.</strong>
          <span className="muted">The rest of the page still works. Reload the page to try again.</span>
        </div>
      );
    }
    return this.props.children;
  }
}

export function FallbackCard({ kind, id, note }: { kind: string; id: string; note?: string }) {
  return (
    <div className="fallback-card" role="note">
      <span className="fallback-kind">{kind}</span>
      <code className="fallback-id">{id}</code>
      <span className="muted">{note ?? "This part is still being built. It will appear here."}</span>
    </div>
  );
}
