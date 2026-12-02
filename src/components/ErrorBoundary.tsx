import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

import { formatUiError } from '../utils/apiClient';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || '알 수 없는 오류가 발생했습니다.',
    };
  }

  override render() {
    if (this.state.hasError) {
      const friendlyMsg = formatUiError(
        new Error(this.state.errorMessage),
        '일시적인 데이터 동기화 오류가 발생했습니다. 새로고침 후 다시 시도해 주세요.'
      );

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold">문제가 발생했습니다</h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
              {friendlyMsg}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white py-2.5 px-4 text-sm font-medium transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              새로고침하여 다시 시도
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
