import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorState {
  error: Error | null;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorState> {
  state: ErrorState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('App crashed:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#f3f1ed] p-6 text-center text-[#1e2226]">
          <div className="max-w-md rounded-2xl border border-[#e2dfd7] bg-white p-6 shadow-sm">
            <h1 className="font-display text-base font-bold">Không tải được giao diện 3D</h1>
            <p className="mt-2 text-xs text-[#626870]">{this.state.error.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-[#1b5e4e] px-4 py-2 text-xs font-semibold text-white hover:bg-[#14493c]"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
