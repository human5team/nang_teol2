import type { ComponentProps, ReactNode } from 'react'
import { Check, CircleAlert, LoaderCircle, ShieldCheck } from 'lucide-react'

export function Button({ variant = 'secondary', type = 'button', className = '', children,
  ...props }: ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  return <button type={type} className={`control ${variant} ${className}`} {...props}>
    {props['aria-pressed'] === true && <Check aria-hidden size={16} />}
    {children}
  </button>
}

export function TextInput({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={`field ${className}`} {...props} />
}

export function ErrorBanner({ children }: { children: ReactNode }) {
  return <div className="notice error" role="alert"><CircleAlert aria-hidden size={19} />{children}</div>
}

export function LoadingIndicator({ label = '불러오는 중' }: { label?: string }) {
  return <span role="status" className="inline-flex items-center gap-2">
    <LoaderCircle aria-hidden size={17} className="motion-safe:animate-spin" />{label}
  </span>
}

export function SafetyNotice() {
  return <aside className="notice safety" role="note">
    <ShieldCheck size={19} aria-hidden />
    AI 레시피는 참고용입니다. 조리 전 식재료의 신선도와 양념·가공품의 알레르기 유발 성분을 직접 확인해 주세요.
  </aside>
}
