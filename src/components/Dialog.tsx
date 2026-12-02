import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export default function Dialog({ children, title, onClose, className = '' }: {
  children: ReactNode
  title: string
  onClose: () => void
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const el = ref.current!
    const before = document.activeElement as HTMLElement | null
    const scrollPosition = window.scrollY
    el.showModal()
    document.body.style.overflow = 'hidden'
    window.scrollTo({ top: scrollPosition, behavior: 'instant' })
    const cancel = (e: Event) => { e.preventDefault(); closeRef.current() }
    el.addEventListener('cancel', cancel)
    return () => {
      el.removeEventListener('cancel', cancel)
      el.close()
      document.body.style.overflow = ''
      before?.focus({ preventScroll: true })
    }
  }, [])
  return <dialog ref={ref} className={`dialog ${className}`} aria-label={title} onClick={e => {
    if (e.target === e.currentTarget) {
      const rect = e.currentTarget.getBoundingClientRect()
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) onClose()
    }
  }}>
    <div className="dialog-top"><span>{title}</span><button className="icon-button" aria-label="关闭弹窗" onClick={onClose}><X size={19} /></button></div>
    {children}
  </dialog>
}
