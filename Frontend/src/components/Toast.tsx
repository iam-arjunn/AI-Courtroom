import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  CheckCircle,
  XCircle,
  AlertTriangle,
  Info,
  X,
} from 'lucide-react';
import type { ToastMessage, ToastType } from '../types/courtroom';

// ─── Toast Context Interface ──────────────────────────────────────────────────
export interface ToastContextValue {
  toasts: ToastMessage[];
  addToast: (type: ToastType, title: string, message: string) => void;
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/**
 * Hook to access toast notifications within any child component.
 */
export function useToast(): {
  toasts: ToastMessage[];
  addToast: (type: ToastType, title: string, message: string) => void;
  removeToast: (id: string) => void;
} {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}

// ─── Toast Style Configuration ───────────────────────────────────────────────
interface ToastStyleConfig {
  icon: React.ComponentType<{ className?: string }>;
  borderClass: string;
  badgeBg: string;
  iconColor: string;
}

const TOAST_STYLES: Record<ToastType, ToastStyleConfig> = {
  success: {
    icon: CheckCircle,
    borderClass: 'border-emerald-500/40',
    badgeBg: 'bg-emerald-500/10',
    iconColor: 'text-emerald-400',
  },
  error: {
    icon: XCircle,
    borderClass: 'border-rose-500/40',
    badgeBg: 'bg-rose-500/10',
    iconColor: 'text-rose-400',
  },
  warning: {
    icon: AlertTriangle,
    borderClass: 'border-amber-500/40',
    badgeBg: 'bg-amber-500/10',
    iconColor: 'text-amber-400',
  },
  info: {
    icon: Info,
    borderClass: 'border-indigo-500/40',
    badgeBg: 'bg-indigo-500/10',
    iconColor: 'text-indigo-400',
  },
};

// ─── Individual Toast Item Component ──────────────────────────────────────────
interface ToastItemProps {
  toast: ToastMessage;
  onRemove: (id: string) => void;
}

const ToastItem: React.FC<ToastItemProps> = ({ toast, onRemove }) => {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onRemove(toast.id);
    }, 5000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [toast.id, onRemove]);

  const styleConfig = TOAST_STYLES[toast.type];
  const IconComponent = styleConfig.icon;

  return (
    <div
      role="alert"
      className={`pointer-events-auto flex items-start space-x-3 w-80 sm:w-96 p-4 rounded-xl glass-panel-darker border ${styleConfig.borderClass} shadow-2xl animate-slide-in-right transition-all duration-300`}
    >
      {/* Icon */}
      <div className={`p-1.5 rounded-lg ${styleConfig.badgeBg} ${styleConfig.iconColor} shrink-0`}>
        <IconComponent className="w-5 h-5" />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 pr-1">
        <h4 className="text-sm font-semibold text-slate-100 leading-tight truncate">
          {toast.title}
        </h4>
        <p className="text-xs text-slate-300 mt-1 leading-relaxed break-words">
          {toast.message}
        </p>
      </div>

      {/* Dismiss Button */}
      <button
        type="button"
        onClick={() => onRemove(toast.id)}
        aria-label="Dismiss notification"
        className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition-colors shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

// ─── Toast Container ──────────────────────────────────────────────────────────
export interface ToastContainerProps {
  toasts?: ToastMessage[];
  onRemove?: (id: string) => void;
}

/**
 * Fixed bottom-right container that displays active toasts.
 * Automatically consumes ToastContext when rendered inside ToastProvider,
 * or accepts explicit props.
 */
export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts: propToasts,
  onRemove: propOnRemove,
}) => {
  const context = useContext(ToastContext);

  const activeToasts = propToasts ?? context?.toasts ?? [];
  const handleRemove = propOnRemove ?? context?.removeToast ?? (() => {});

  if (activeToasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="fixed bottom-4 right-4 z-50 flex flex-col space-y-2 pointer-events-none max-h-[calc(100vh-2rem)] overflow-y-auto overflow-x-hidden p-1"
    >
      {activeToasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onRemove={handleRemove} />
      ))}
    </div>
  );
};

// ─── Toast Provider ───────────────────────────────────────────────────────────
export interface ToastProviderProps {
  children: ReactNode;
}

/**
 * Context provider that maintains toast notifications across the application.
 * Automatically renders the ToastContainer at bottom-right.
 */
export const ToastProvider: React.FC<ToastProviderProps> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const addToast = useCallback((type: ToastType, title: string, message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const newToast: ToastMessage = { id, type, title, message };
    setToasts((prev) => [...prev, newToast]);
  }, []);

  const contextValue = useMemo(
    () => ({
      toasts,
      addToast,
      removeToast,
    }),
    [toasts, addToast, removeToast]
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </ToastContext.Provider>
  );
};

export default ToastProvider;
