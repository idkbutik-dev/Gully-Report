import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = 'Something went wrong while loading GullyReport.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed?.error) {
        readable = `Data access error (${parsed.operationType || 'read'}): ${parsed.error}`;
      }
    } catch {
      if (error.message) readable = error.message;
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-[#F3F8F8] flex items-center justify-center p-6">
        <div className="max-w-md w-full civic-card rounded-2xl p-6 space-y-4">
          <h1 className="text-xl font-bold text-slate-900">
            Unable to display this view
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="civic-btn-primary min-h-[44px] px-5 py-2.5 text-sm rounded-xl cursor-pointer"
          >
            Reload application
          </button>
        </div>
      </div>
    );
  }
}
