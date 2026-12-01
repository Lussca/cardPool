'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CardImage } from '@/components/CardImage';
import type {
  IdentifyCandidate,
  IdentifyResponse,
  PrintingItem,
  PrintingsResponse,
} from '@/lib/types';

interface ScannerProps {
  userName: string;
}

type Phase = 'idle' | 'starting' | 'ready' | 'loading-ocr' | 'processing' | 'result';

interface OcrWorker {
  recognize(image: HTMLCanvasElement): Promise<{ data: { text: string; confidence: number } }>;
  setParameters(params: Record<string, string>): Promise<unknown>;
  terminate(): Promise<unknown>;
}

interface OcrGlobal {
  createWorker(
    langs: string,
    oem?: number,
    options?: { logger?: (message: { status?: string; progress?: number }) => void },
  ): Promise<OcrWorker>;
}

declare global {
  interface Window {
    Tesseract?: OcrGlobal;
  }
}

const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';

/** Faixas da carta (proporção 0–1) usadas para o OCR. */
const NAME_BAND = { x: 0.04, y: 0.03, w: 0.7, h: 0.14 };
const NUMBER_BAND = { x: 0.03, y: 0.9, w: 0.34, h: 0.09 };

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ScanResult {
  preview: string;
  lines: string[];
  numberText: string;
  number: string | null;
  candidates: IdentifyCandidate[];
}

let tesseractPromise: Promise<OcrGlobal> | null = null;

function loadTesseract(): Promise<OcrGlobal> {
  if (typeof window === 'undefined') return Promise.reject(new Error('sem navegador'));
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractPromise) return tesseractPromise;

  tesseractPromise = new Promise<OcrGlobal>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TESSERACT_URL;
    script.async = true;
    script.onload = () => {
      if (window.Tesseract) resolve(window.Tesseract);
      else reject(new Error('Leitor não carregou.'));
    };
    script.onerror = () => reject(new Error('Não foi possível baixar o leitor de cartas.'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    tesseractPromise = null;
    throw error;
  });

  return tesseractPromise;
}

function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 3)
    .slice(0, 30);
}

function cameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Permissão da câmera negada. Envie uma foto ou libere a câmera no navegador.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'Nenhuma câmera encontrada. Você pode enviar uma foto da carta.';
  }
  if (name === 'NotReadableError') {
    return 'A câmera está em uso por outro aplicativo.';
  }
  return 'Não foi possível abrir a câmera. Tente enviar uma foto.';
}

/** Retângulo da carta (guia) em coordenadas do frame real do vídeo. */
function videoCardBox(video: HTMLVideoElement, guide: HTMLElement): Rect | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const videoRect = video.getBoundingClientRect();
  const guideRect = guide.getBoundingClientRect();

  // O vídeo usa object-contain: o conteúdo real fica centralizado.
  const scale = Math.min(videoRect.width / vw, videoRect.height / vh);
  const contentW = vw * scale;
  const contentH = vh * scale;
  const offsetX = videoRect.left + (videoRect.width - contentW) / 2;
  const offsetY = videoRect.top + (videoRect.height - contentH) / 2;

  return {
    x: (guideRect.left - offsetX) / scale,
    y: (guideRect.top - offsetY) / scale,
    w: guideRect.width / scale,
    h: guideRect.height / scale,
  };
}

function bandOf(card: Rect, band: Rect): Rect {
  return {
    x: card.x + band.x * card.w,
    y: card.y + band.y * card.h,
    w: band.w * card.w,
    h: band.h * card.h,
  };
}

/** Recorta a faixa, amplia e realça o contraste para o OCR. */
function drawCrop(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  rect: Rect,
  scale: number,
): HTMLCanvasElement {
  const x = Math.max(0, Math.round(rect.x));
  const y = Math.max(0, Math.round(rect.y));
  const w = Math.max(1, Math.min(Math.round(rect.w), sourceWidth - x));
  const h = Math.max(1, Math.min(Math.round(rect.h), sourceHeight - y));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));

  const context = canvas.getContext('2d');
  if (!context) return canvas;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height);

  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const value = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 128));
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function drawPreview(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  card: Rect,
): string {
  const targetWidth = Math.min(360, Math.max(1, Math.round(card.w)));
  const ratio = targetWidth / card.w;
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = Math.max(1, Math.round(card.h * ratio));
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.drawImage(
    source,
    Math.max(0, card.x),
    Math.max(0, card.y),
    Math.min(card.w, sourceWidth),
    Math.min(card.h, sourceHeight),
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return canvas.toDataURL('image/jpeg', 0.8);
}

export function Scanner({ userName }: ScannerProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<OcrWorker | null>(null);
  const workerPromise = useRef<Promise<OcrWorker> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>('idle');
  const [cameraOn, setCameraOn] = useState(false);
  const [streamVersion, setStreamVersion] = useState(0);
  const [facing, setFacing] = useState<'user' | 'environment'>('environment');
  const [loadProgress, setLoadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [selectedPrintingId, setSelectedPrintingId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [allPrintings, setAllPrintings] = useState<PrintingItem[] | null>(null);
  const [debug, setDebug] = useState(false);

  const stopCamera = useCallback(() => {
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }, []);

  useEffect(() => {
    return () => {
      for (const track of streamRef.current?.getTracks() ?? []) track.stop();
      void workerRef.current?.terminate();
    };
  }, []);

  const startCamera = useCallback(
    async (mode: 'user' | 'environment') => {
      setError(null);
      setPhase('starting');
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw Object.assign(new Error('sem câmera'), { name: 'NotFoundError' });
        }
        for (const track of streamRef.current?.getTracks() ?? []) track.stop();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        streamRef.current = stream;
        setCameraOn(true);
        setStreamVersion((value) => value + 1);
        setPhase('ready');
      } catch (cameraFailure) {
        setError(cameraError(cameraFailure));
        setPhase('idle');
        setCameraOn(false);
      }
    },
    [],
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamRef.current) return;
    video.srcObject = streamRef.current;
    const play = video.play();
    if (play) play.catch(() => setError('Toque na tela para iniciar a câmera.'));
  }, [cameraOn, streamVersion]);

  const ensureWorker = useCallback(async (): Promise<OcrWorker> => {
    if (workerRef.current) return workerRef.current;
    if (workerPromise.current) return workerPromise.current;

    workerPromise.current = (async () => {
      setPhase('loading-ocr');
      setLoadProgress(0);
      const tesseract = await loadTesseract();
      const worker = await tesseract.createWorker('por+eng', 1, {
        logger: (message) => {
          if (message.status === 'loading language traineddata' && message.progress) {
            setLoadProgress(Math.round(message.progress * 100));
          }
        },
      });
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      workerRef.current = worker;
      return worker;
    })().catch((workerError: unknown) => {
      workerPromise.current = null;
      throw workerError;
    });

    return workerPromise.current;
  }, []);

  const identify = useCallback(
    async (nameCanvas: HTMLCanvasElement, numberCanvas: HTMLCanvasElement, preview: string) => {
      const worker = await ensureWorker();
      setPhase('processing');
      const nameData = await worker.recognize(nameCanvas);
      const numberData = await worker.recognize(numberCanvas);

      const lines = linesOf(nameData.data.text);
      const numberText = numberData.data.text;

      const response = await fetch('/api/identify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lines, numberText }),
      });

      if (response.status === 401) {
        router.push('/login');
        return;
      }
      if (!response.ok) {
        setError('Não foi possível identificar a carta.');
        setPhase('ready');
        return;
      }

      const data = (await response.json()) as IdentifyResponse;
      const first = data.candidates[0];
      setResult({ preview, lines, numberText, number: data.number, candidates: data.candidates });
      setSelectedName(first?.name ?? null);
      setSelectedPrintingId(first?.printings[0]?.id ?? null);
      setQty(1);
      setAdded(null);
      setShowAll(false);
      setAllPrintings(null);
      setPhase('result');
      if (data.candidates.length === 0) {
        setError('Não reconheci o nome. Tente aproximar a carta ou busque manualmente.');
      } else {
        setError(null);
      }
    },
    [ensureWorker, router],
  );

  const capture = useCallback(async () => {
    const video = videoRef.current;
    const guide = guideRef.current;
    if (!video || !guide) return;
    const card = videoCardBox(video, guide);
    if (!card) return;

    setError(null);
    setAdded(null);
    try {
      const nameCanvas = drawCrop(video, video.videoWidth, video.videoHeight, bandOf(card, NAME_BAND), 3);
      const numberCanvas = drawCrop(
        video,
        video.videoWidth,
        video.videoHeight,
        bandOf(card, NUMBER_BAND),
        4,
      );
      const preview = drawPreview(video, video.videoWidth, video.videoHeight, card);
      await identify(nameCanvas, numberCanvas, preview);
    } catch {
      setError('Falha ao ler a carta. Tente de novo.');
      setPhase('ready');
    }
  }, [identify]);

  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      if ((event.code === 'Space' || event.code === 'Enter') && phase === 'ready') {
        event.preventDefault();
        void capture();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, capture]);

  const onFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;

      setError(null);
      setAdded(null);
      setPhase('processing');
      try {
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        await image.decode();

        const card: Rect = { x: 0, y: 0, w: image.naturalWidth, h: image.naturalHeight };
        const nameCanvas = drawCrop(image, card.w, card.h, bandOf(card, NAME_BAND), 3);
        const numberCanvas = drawCrop(image, card.w, card.h, bandOf(card, NUMBER_BAND), 4);
        const preview = drawPreview(image, card.w, card.h, card);

        await identify(nameCanvas, numberCanvas, preview);
        URL.revokeObjectURL(url);
      } catch {
        setError('Não consegui abrir a foto. Tente outra imagem.');
        setPhase(cameraOn ? 'ready' : 'idle');
      }
    },
    [identify, cameraOn],
  );

  const candidate = result?.candidates.find((item) => item.name === selectedName) ?? result?.candidates[0] ?? null;
  const printings =
    showAll && allPrintings ? allPrintings : candidate?.printings ?? [];
  const selectedPrinting = printings.find((printing) => printing.id === selectedPrintingId) ?? null;

  function chooseCandidate(item: IdentifyCandidate): void {
    setSelectedName(item.name);
    setSelectedPrintingId(item.printings[0]?.id ?? null);
    setShowAll(false);
    setAllPrintings(null);
    setQty(1);
    setAdded(null);
  }

  async function loadAllEditions(): Promise<void> {
    if (!candidate) return;
    if (showAll) {
      setShowAll(false);
      return;
    }
    if (allPrintings) {
      setShowAll(true);
      return;
    }
    try {
      const response = await fetch(`/api/printings?name=${encodeURIComponent(candidate.name)}`);
      if (response.status === 401) {
        router.push('/login');
        return;
      }
      if (!response.ok) return;
      const data = (await response.json()) as PrintingsResponse;
      setAllPrintings(data.printings);
      setShowAll(true);
    } catch {
      setError('Não foi possível carregar todas as edições.');
    }
  }

  async function addToPool(): Promise<void> {
    if (!selectedPrinting || adding) return;
    setAdding(true);
    setError(null);
    try {
      const response = await fetch('/api/pool/adjust', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cardId: selectedPrinting.id, delta: qty }),
      });
      if (response.status === 401) {
        router.push('/login');
        return;
      }
      if (!response.ok) {
        setError('Não foi possível adicionar ao pool.');
        return;
      }
      const data = (await response.json()) as { qty: number };

      setResult((current) =>
        current
          ? {
              ...current,
              candidates: current.candidates.map((item) => ({
                ...item,
                printings: item.printings.map((printing) =>
                  printing.id === selectedPrinting.id
                    ? { ...printing, qty: data.qty }
                    : printing,
                ),
              })),
            }
          : current,
      );
      setAllPrintings((current) =>
        current
          ? current.map((printing) =>
              printing.id === selectedPrinting.id ? { ...printing, qty: data.qty } : printing,
            )
          : current,
      );

      setAdded(
        `${selectedPrinting.namePt ?? selectedPrinting.name} · ${selectedPrinting.setCode ?? ''} ${
          selectedPrinting.localId ?? ''
        } ×${qty}`,
      );
      setQty(1);
    } catch {
      setError('Falha de rede ao adicionar.');
    } finally {
      setAdding(false);
    }
  }

  function scanAgain(): void {
    setResult(null);
    setSelectedName(null);
    setSelectedPrintingId(null);
    setAdded(null);
    setError(null);
    setShowAll(false);
    setAllPrintings(null);
    setPhase(cameraOn ? 'ready' : 'idle');
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-neutral-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-base">📷</span>
          <h1 className="text-sm font-semibold text-neutral-100">
            Card<span className="text-emerald-400">Pool</span>{' '}
            <span className="font-normal text-neutral-500">· escanear carta</span>
          </h1>
        </div>
        <div className="flex items-center gap-2 text-[11px]">
          <span className="text-neutral-400">{userName}</span>
          <a
            href="/"
            className="rounded-md border border-neutral-700 px-2 py-1 text-neutral-300 transition hover:border-neutral-500"
          >
            ← pool
          </a>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-[1.15fr_1fr]">
        <section className="flex min-h-0 flex-col gap-2">
          <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-neutral-800 bg-black">
            {cameraOn ? (
              <>
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="absolute inset-0 h-full w-full object-contain"
                />
                <div
                  ref={guideRef}
                  className="relative z-10 rounded-lg border-2 border-dashed border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
                  style={{ height: '84%', aspectRatio: '63 / 88' }}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 text-center text-[10px] text-neutral-400">
                  enquadre a carta dentro da moldura
                </div>
              </>
            ) : result?.preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={result.preview}
                alt="Carta fotografada"
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-3 p-6 text-center">
                <span className="text-4xl">🃏</span>
                <p className="text-sm text-neutral-300">Leia uma carta com a webcam ou envie uma foto</p>
                <p className="max-w-xs text-[11px] text-neutral-500">
                  O texto é lido no seu navegador; a imagem não sai do seu computador.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void startCamera(facing)}
                    className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-neutral-950 transition hover:bg-emerald-400"
                  >
                    Ligar câmera
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300 transition hover:border-neutral-500"
                  >
                    Enviar foto
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cameraOn ? (
              <>
                <button
                  type="button"
                  onClick={() => void capture()}
                  disabled={phase === 'processing' || phase === 'loading-ocr' || phase === 'starting'}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-500"
                >
                  {phase === 'loading-ocr'
                    ? `Carregando leitor ${loadProgress}%`
                    : phase === 'processing'
                      ? 'Lendo…'
                      : 'Ler carta (espaço)'}
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300 transition hover:border-neutral-500"
                >
                  Foto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = facing === 'environment' ? 'user' : 'environment';
                    setFacing(next);
                    void startCamera(next);
                  }}
                  className="rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300 transition hover:border-neutral-500"
                  title="Trocar câmera"
                >
                  🔄
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-400 transition hover:border-neutral-500"
                >
                  Desligar
                </button>
              </>
            ) : result ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300 transition hover:border-neutral-500"
              >
                Enviar outra foto
              </button>
            ) : null}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => void onFile(event)}
            />
          </div>

          {error && <p className="text-[11px] text-amber-400">{error}</p>}
        </section>

        <aside className="flex min-h-0 flex-col gap-2 overflow-y-auto rounded-2xl border border-neutral-800 bg-neutral-900/40 p-3">
          {result ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                    {added ? 'Adicionado ao pool' : 'Confirme a carta'}
                  </h2>
                  <p className="text-sm font-semibold text-neutral-100">
                    {candidate?.namePt ?? candidate?.name ?? 'Não identificado'}
                  </p>
                  {candidate?.namePt && candidate.name !== candidate.namePt ? (
                    <p className="text-[11px] text-neutral-500">{candidate.name}</p>
                  ) : null}
                </div>
                {result.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={result.preview}
                    alt=""
                    className="h-20 w-auto rounded border border-neutral-800 object-contain"
                  />
                ) : null}
              </div>

              {result.candidates.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  {result.candidates.slice(0, 4).map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => chooseCandidate(item)}
                      className={`rounded-full border px-2 py-0.5 text-[10px] transition ${
                        item.name === candidate?.name
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                          : 'border-neutral-700 text-neutral-400 hover:border-neutral-500'
                      }`}
                      title={`score ${item.score}`}
                    >
                      {item.namePt ?? item.name}
                    </button>
                  ))}
                </div>
              )}

              {result.number ? (
                <p className="text-[10px] text-neutral-500">
                  número lido: <span className="text-neutral-300">{result.number}</span>
                  {candidate?.numberMatched ? ' · edição localizada' : ' · sem edição correspondente'}
                </p>
              ) : (
                <p className="text-[10px] text-neutral-600">número não lido (sem problema)</p>
              )}

              <div className="space-y-1">
                {printings.map((printing) => {
                  const active = printing.id === selectedPrintingId;
                  return (
                    <button
                      key={printing.id}
                      type="button"
                      onClick={() => setSelectedPrintingId(printing.id)}
                      className={`flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                        active
                          ? 'border-emerald-500/60 bg-emerald-500/10'
                          : 'border-neutral-800 hover:border-neutral-600'
                      }`}
                    >
                      <CardImage src={printing.image} className="h-12 w-9 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs text-neutral-200">
                          {printing.setName ?? printing.setCode ?? 'Edição'}
                        </p>
                        <p className="text-[10px] text-neutral-500">
                          {printing.setCode ?? '—'} {printing.localId ?? ''}
                          {printing.releaseDate ? ` · ${printing.releaseDate.slice(0, 4)}` : ''}
                          {printing.qty > 0 ? ` · ${printing.qty} no pool` : ''}
                        </p>
                      </div>
                      {active && <span className="text-xs text-emerald-400">✓</span>}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => void loadAllEditions()}
                className="self-start text-[10px] text-neutral-500 underline-offset-2 hover:text-neutral-300 hover:underline"
              >
                {showAll ? 'mostrar só as prováveis' : 'ver todas as edições'}
              </button>

              <div className="mt-auto flex items-center justify-between gap-2 border-t border-neutral-800 pt-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={qty <= 1}
                    onClick={() => setQty((value) => Math.max(1, value - 1))}
                    className="h-7 w-7 rounded border border-neutral-700 text-xs text-neutral-300 disabled:opacity-30"
                  >
                    −
                  </button>
                  <span className="w-6 text-center text-sm font-semibold text-neutral-100">{qty}</span>
                  <button
                    type="button"
                    disabled={qty >= 99}
                    onClick={() => setQty((value) => Math.min(99, value + 1))}
                    className="h-7 w-7 rounded border border-neutral-700 text-xs text-neutral-300 disabled:opacity-30"
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void addToPool()}
                  disabled={!selectedPrinting || adding}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-500"
                >
                  {adding ? 'Adicionando…' : 'Adicionar ao pool'}
                </button>
              </div>

              {added && (
                <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300">
                  {added}
                </p>
              )}

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={scanAgain}
                  className="text-xs text-emerald-400 underline-offset-2 hover:underline"
                >
                  Escanear outra
                </button>
                <a href="/" className="text-xs text-neutral-400 underline-offset-2 hover:underline">
                  ver coleção →
                </a>
              </div>

              <button
                type="button"
                onClick={() => setDebug((value) => !value)}
                className="self-start text-[10px] text-neutral-600 hover:text-neutral-400"
              >
                {debug ? 'esconder diagnóstico' : 'diagnóstico'}
              </button>
              {debug && (
                <div className="space-y-1 rounded-lg border border-neutral-800 bg-neutral-950 p-2 text-[10px] text-neutral-500">
                  <p className="text-neutral-400">OCR ({result.lines.length} linhas):</p>
                  <pre className="whitespace-pre-wrap break-words">
                    {result.lines.join('\n') || '(vazio)'}
                  </pre>
                  <p className="text-neutral-400">número bruto:</p>
                  <pre className="whitespace-pre-wrap break-words">
                    {result.numberText || '(vazio)'}
                  </pre>
                  <p className="text-neutral-400">candidatos:</p>
                  <pre className="whitespace-pre-wrap break-words">
                    {result.candidates
                      .map((item) => `${item.score.toFixed(2)}  ${item.name}`)
                      .join('\n') || '(nenhum)'}
                  </pre>
                </div>
              )}

              {result.candidates.length === 0 && (
                <a
                  href={`/?q=${encodeURIComponent(result.lines[0] ?? '')}`}
                  className="text-xs text-neutral-300 underline"
                >
                  buscar manualmente na coleção →
                </a>
              )}
            </>
          ) : (
            <div className="space-y-3 p-2">
              <h2 className="text-sm font-semibold text-neutral-200">Como funciona</h2>
              <ol className="list-decimal space-y-1.5 pl-4 text-xs text-neutral-400">
                <li>Ligue a câmera (ou envie uma foto da carta).</li>
                <li>Encaixe a carta na moldura verde, com a parte de cima reta.</li>
                <li>Toque em <strong className="text-neutral-200">Ler carta</strong> ou aperte espaço.</li>
                <li>Confira o nome, escolha a edição e adicione.</li>
              </ol>
              <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-2 text-[11px] text-neutral-500">
                <p className="text-neutral-400">Dicas para acertar de primeira</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  <li>evite reflexo direto na carta (foil);</li>
                  <li>preencha a moldura com a carta;</li>
                  <li>luz de cima ou de frente, sem sombra.</li>
                </ul>
              </div>
              <p className="text-[10px] text-neutral-600">
                Primeiro uso baixa ~8 MB do leitor (fica em cache). Funciona melhor no Chrome/Edge.
                No celular é preciso HTTPS.
              </p>
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}
