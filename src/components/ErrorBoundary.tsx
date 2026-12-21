import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CubeRush runtime error:', error, info.componentStack);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh w-screen flex items-center justify-center p-6 bg-[#E7ECF5] text-[#1F2937]">
          <div className="clay-card max-w-md w-full p-6 text-center flex flex-col items-center gap-3">
            <h1 className="font-display text-lg font-bold text-[#1F2937]">
              Something went wrong
            </h1>
            <p className="text-[13px] text-[#526179] leading-relaxed break-words max-w-full">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="clay-btn-primary mt-2 px-5 py-2.5 text-[13px] font-semibold rounded-2xl cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
