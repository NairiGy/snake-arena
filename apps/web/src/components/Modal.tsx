import { useEffect, useRef, type ReactNode } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

interface ModalProps {
  titleId: string;
  title: string;
  children: ReactNode;
  onDismiss?: () => void;
}

export function Modal({ titleId, title, children, onDismiss }: ModalProps) {
  const { t } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const dismiss = () => {
    if (!onDismiss) return;
    ref.current?.close();
    onDismiss();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="fixed inset-0 z-50 m-0 h-dvh max-h-none w-screen max-w-none items-center justify-center bg-[#18181B]/40 p-4 open:flex backdrop:bg-transparent"
    >
      <section className="max-h-full w-full max-w-lg overflow-y-auto border-2 border-ink bg-white p-5 text-ink shadow-hard sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl font-black uppercase">{title}</h2>
          {onDismiss && (
            <button
              type="button"
              onClick={dismiss}
              className="border-2 border-ink bg-paper px-2 py-1 font-mono text-xs font-bold shadow-hard"
            >
              {t.closeBtn}
            </button>
          )}
        </div>
        {children}
      </section>
    </dialog>
  );
}
