import React, { Component, type ReactNode } from 'react';

export interface GenericRecoveryViewProps {
  readonly onRecover: () => void;
}

export function GenericRecoveryView({ onRecover }: GenericRecoveryViewProps) {
  return (
    <main className="recovery-view">
      <p className="recovery-view__kicker">Workspace interrupted</p>
      <h1>WritersBlock needs a fresh page.</h1>
      <p>Your work remains untouched. Reload the local workspace to continue.</p>
      <button onClick={onRecover} type="button">
        Reload workspace
      </button>
    </main>
  );
}

interface RendererErrorBoundaryProps {
  readonly children: ReactNode;
  readonly onRecover: () => void;
}

interface RendererErrorBoundaryState {
  readonly failed: boolean;
}

export class RendererErrorBoundary extends Component<
  RendererErrorBoundaryProps,
  RendererErrorBoundaryState
> {
  state: RendererErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(error: unknown): RendererErrorBoundaryState {
    void error;
    return { failed: true };
  }

  render() {
    if (this.state.failed) return <GenericRecoveryView onRecover={this.props.onRecover} />;
    return this.props.children;
  }
}
