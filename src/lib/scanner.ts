import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Reads barcodes from the camera. The same decoder runs everywhere (iPhones have none built in).
prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith('.wasm') ? new URL(wasmUrl, document.baseURI).href : prefix + p) } })

export interface Camera {
  stop(): void
  /** Null when this camera has no light. */
  light: ((on: boolean) => Promise<void>) | null
}

export async function startCamera(video: HTMLVideoElement, onCode: (text: string) => void): Promise<Camera> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the camera here. Type the code instead.")
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
  } catch (e) {
    const n = (e as Error).name
    throw new Error(n === 'NotAllowedError' ? 'The camera is blocked. Allow it for this site in your browser settings, then try again.' : n === 'NotFoundError' ? 'No camera found. Type the code instead.' : 'The camera could not start. Close other apps using it and try again.')
  }
  let on = true
  const track = stream.getVideoTracks()[0]
  const stop = () => {
    on = false
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
  }
  video.srcObject = stream
  await video.play().catch(() => undefined)
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  void (async () => {
    while (on) {
      if (video.readyState >= 2 && video.videoWidth && !document.hidden) {
        const k = Math.min(1, 1280 / video.videoWidth)
        canvas.width = video.videoWidth * k
        canvas.height = video.videoHeight * k
        g.drawImage(video, 0, 0, canvas.width, canvas.height)
        const found = await readBarcodes(g.getImageData(0, 0, canvas.width, canvas.height), {
          formats: ['Code128', 'QRCode', 'Code39', 'EAN13', 'EAN8', 'UPCA', 'UPCE', 'DataMatrix'],
          maxNumberOfSymbols: 4
        }).catch(() => [])
        // With several labels in view, take the one nearest the middle.
        const mid = (r: (typeof found)[number]) => Math.hypot((r.position.topLeft.x + r.position.bottomRight.x) / 2 - canvas.width / 2, (r.position.topLeft.y + r.position.bottomRight.y) / 2 - canvas.height / 2)
        const hit = found.filter((r) => r.isValid && r.text).sort((a, b) => mid(a) - mid(b))[0]
        if (hit && on) {
          navigator.vibrate?.(60)
          onCode(hit.text)
          return
        }
      }
      await new Promise((r) => setTimeout(r, 80))
    }
  })()
  const canLight = !!(track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch
  return { stop, light: canLight ? (v) => track.applyConstraints({ advanced: [{ torch: v } as MediaTrackConstraintSet] }).catch(() => undefined) : null }
}
