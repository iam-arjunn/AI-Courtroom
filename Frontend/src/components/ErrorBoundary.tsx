import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * React Error Boundary class component that catches render errors
 * and displays a styled dark glass-panel fallback UI with recovery option.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('AI-Courtroom ErrorBoundary caught an unhandled render error:', error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-[400px] flex items-center justify-center p-6 w-full">
          <div className="glass-panel-darker max-w-lg w-full p-8 border border-rose-500/30 shadow-2xl text-center space-y-6 animate-fade-in">
            {/* Alert Icon Badge */}
            <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mx-auto text-rose-400 shadow-inner">
              <AlertTriangle className="w-8 h-8" />
            </div>

            {/* Error Heading and Description */}
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-slate-100 tracking-tight">
                Courtroom Session Interrupted
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                An unexpected judicial error occurred while rendering the courtroom proceedings.
              </p>
            </div>

            {/* Detailed Error Message Box */}
            {this.state.error?.message && (
              <div className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-lg text-left text-xs font-mono text-rose-300 break-words max-h-32 overflow-y-auto">
                <span className="text-rose-500 font-semibold select-none mr-2">Error:</span>
                {this.state.error.message}
              </div>
            )}

            {/* Recovery Action */}
            <div className="pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="btn-primary inline-flex items-center space-x-2 text-sm font-medium shadow-lg hover:shadow-indigo-500/20"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
