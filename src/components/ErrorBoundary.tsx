import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed?.error) {
        readable = `Database operation (${parsed.operationType || 'unknown'} on ${parsed.path || 'unknown'}) failed: ${parsed.error}`;
      }
    } catch {
      // keep plain message
    }
    return { hasError: true, message: readable };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    window.location.href = '/';
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FFF7F0] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF1EB] text-[#E53E00] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#1F1F1F]">Something went wrong</h1>
            <p className="text-sm text-[#6B625B] leading-relaxed break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-brand-gradient text-white text-sm font-semibold min-h-[44px] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Return to Deals
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
