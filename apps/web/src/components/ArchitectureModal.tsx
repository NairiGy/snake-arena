import { useEffect, useRef } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

interface ArchitectureModalProps {
  open: boolean;
  onClose: () => void;
}

export function ArchitectureModal({ open, onClose }: ArchitectureModalProps) {
  const { t, ui } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  if (!open) return null;

  const dismiss = () => {
    ref.current?.close();
    onClose();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="architecture-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="fixed inset-0 z-50 m-0 h-dvh max-h-none w-screen max-w-none items-center justify-center bg-[#18181B]/50 p-3 text-ink open:flex backdrop:bg-transparent sm:p-4"
    >
      <div className="max-h-[90dvh] w-full max-w-4xl overflow-y-auto border-4 border-[#18181B] bg-[#F4F4F0] p-4 shadow-[8px_8px_0px_#18181B] sm:p-6">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between border-b-2 border-[#18181B] pb-3">
          <div>
            <span className="inline-block border border-[#18181B] bg-[#84CC16] px-2 py-0.5 font-mono text-[11px] font-bold">
              {t.archBadge}
            </span>
            <h2 id="architecture-title" className="mt-1 text-2xl font-black tracking-tight text-[#18181B] sm:text-3xl">
              {t.archTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="border-2 border-[#18181B] bg-white px-3 py-1.5 font-mono text-xs font-bold shadow-[3px_3px_0px_#18181B] hover:bg-[#FDE047]"
          >
            {t.closeBtn} [ESC]
          </button>
        </div>

        {/* Visual 3-Stage Architecture Diagram */}
        <div className="mb-6 border-2 border-[#18181B] bg-white p-4 shadow-[4px_4px_0px_#18181B] sm:p-6">
          <div className="grid items-center gap-4 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)_auto_minmax(0,1fr)]">
            {/* Node 01: React Client */}
            <div className="border-2 border-[#18181B] bg-[#FEFCE8] p-3.5 shadow-[4px_4px_0px_#18181B]">
              <div className="flex flex-wrap items-center justify-between gap-1 border-b-2 border-[#18181B] pb-1.5 font-mono text-[11px] font-black">
                <span>01 • {ui.clientEdge}</span>
                <span className="bg-[#2563EB] px-1.5 py-0.5 text-white">REACT</span>
              </div>
              <div className="mt-2.5 space-y-1.5 font-mono text-xs">
                <div className="border border-[#18181B] bg-white px-2 py-1 font-bold">
                  {ui.canvasRenderer}
                </div>
                <div className="border border-[#18181B] bg-white px-2 py-1">
                  {ui.socketCount}
                </div>
                <div className="border border-[#18181B] bg-white px-2 py-1">
                  {ui.lagSimulator}
                </div>
              </div>
            </div>

            {/* Connector 1: Client <-> Go */}
            <div className="flex flex-col items-center justify-center font-mono text-[10px] font-bold">
              <span className="mb-1 border border-[#18181B] bg-[#FDE047] px-1.5 py-0.5">
                WS • 10HZ JSON
              </span>
              <svg
                className="hidden h-8 w-20 lg:block"
                viewBox="0 0 80 32"
                fill="none"
              >
                <line x1="4" y1="10" x2="72" y2="10" stroke="#18181B" strokeWidth="2.5" />
                <polygon points="76,10 68,5 68,15" fill="#18181B" />
                <line x1="76" y1="22" x2="8" y2="22" stroke="#2563EB" strokeWidth="2.5" />
                <polygon points="4,22 12,17 12,27" fill="#2563EB" />
              </svg>
              <span className="lg:hidden">↕</span>
              <span className="mt-1 text-[#52525B]">INPUT / STATE_TICK</span>
            </div>

            {/* Node 02: Go Realtime Server */}
            <div className="border-2 border-[#18181B] bg-[#EFF6FF] p-3.5 shadow-[4px_4px_0px_#18181B]">
              <div className="flex flex-wrap items-center justify-between gap-1 border-b-2 border-[#18181B] pb-1.5 font-mono text-[11px] font-black">
                <span>02 • {ui.coreEngine}</span>
                <span className="bg-[#18181B] px-1.5 py-0.5 text-[#84CC16]">GO 1.22</span>
              </div>
              <div className="mt-2.5 space-y-1.5 font-mono text-xs">
                <div className="border border-[#18181B] bg-white px-2 py-1 font-bold">
                  {ui.roomHub}
                </div>
                <div className="border border-[#18181B] bg-white px-2 py-1">
                  {ui.inputBuffer}
                </div>
                <div className="border border-[#18181B] bg-white px-2 py-1">
                  {ui.matchmaker}
                </div>
              </div>
            </div>

            {/* Connector 2: Go <-> Python */}
            <div className="flex flex-col items-center justify-center font-mono text-[10px] font-bold">
              <span className="mb-1 border border-[#18181B] bg-[#EA580C] px-1.5 py-0.5 text-white">
                WS + HTTP POST
              </span>
              <svg
                className="hidden h-8 w-20 lg:block"
                viewBox="0 0 80 32"
                fill="none"
              >
                <line
                  x1="4"
                  y1="10"
                  x2="72"
                  y2="10"
                  stroke="#18181B"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                />
                <polygon points="76,10 68,5 68,15" fill="#18181B" />
                <line x1="76" y1="22" x2="8" y2="22" stroke="#EA580C" strokeWidth="2.5" />
                <polygon points="4,22 12,17 12,27" fill="#EA580C" />
              </svg>
              <span className="lg:hidden">↕</span>
              <span className="mt-1 max-w-24 text-center text-[#52525B]">{ui.botTransport}</span>
            </div>

            {/* Node 03: Python AI & Analytics */}
            <div className="border-2 border-[#18181B] bg-[#FFF7ED] p-3.5 shadow-[4px_4px_0px_#18181B]">
              <div className="flex flex-wrap items-center justify-between gap-1 border-b-2 border-[#18181B] pb-1.5 font-mono text-[11px] font-black">
                <span>03 • {ui.aiStats}</span>
                <span className="bg-[#EA580C] px-1.5 py-0.5 text-white">PYTHON</span>
              </div>
              <div className="mt-2.5 space-y-1.5 font-mono text-xs">
                <div className="border border-[#18181B] bg-white px-2 py-1 font-bold">
                  FastAPI + WebSockets
                </div>
                <div className="border border-[#18181B] bg-white px-2 py-1">
                  {ui.floodFill}
                </div>
                <div className="border border-[#18181B] bg-white px-2 py-1">
                  {ui.spatialHeatmap}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Concise Breakdown */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="border-2 border-[#18181B] bg-white p-3.5">
            <h3 className="font-mono text-xs font-black text-[#2563EB]">
              {t.whyGoTitle}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
              {t.whyGoText}
            </p>
          </div>
          <div className="border-2 border-[#18181B] bg-white p-3.5">
            <h3 className="font-mono text-xs font-black text-[#EA580C]">
              {t.whyPyTitle}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
              {t.whyPyText}
            </p>
          </div>
          <div className="border-2 border-[#18181B] bg-white p-3.5">
            <h3 className="font-mono text-xs font-black text-[#18181B]">
              {t.whyDualTitle}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
              {t.whyDualText}
            </p>
          </div>
        </div>
      </div>
    </dialog>
  );
}
