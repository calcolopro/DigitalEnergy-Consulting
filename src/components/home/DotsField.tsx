'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * A field of dots behind its parent section. They wake up under the pointer,
 * gold on the left and green on the right, like the monogram.
 *
 * On a phone there is no pointer and a canvas this tall stutters, so there the
 * dots are plain CSS: a still layer, and bands of brighter dots whose opacity
 * rolls down the page as a wave. Only opacity changes, so nothing is redrawn.
 */
const TOUCH = '(hover: none), (max-width: 767px)'
const BAND = 54 // three rows of dots

export default function DotsField() {
  const ref = useRef<HTMLCanvasElement>(null)
  const auto = useRef<HTMLDivElement>(null)
  const [bands, setBands] = useState(0)

  useEffect(() => {
    const el = auto.current
    const box = el?.parentElement
    if (!el || !box || !window.matchMedia(TOUCH).matches) return
    const count = () => setBands(Math.ceil(box.clientHeight / BAND))
    // Off screen the wave is paused.
    const io = new IntersectionObserver(es => el.classList.toggle('paused', !es[0].isIntersecting))
    const ro = new ResizeObserver(count)
    count(); io.observe(box); ro.observe(box)
    return () => { io.disconnect(); ro.disconnect() }
  }, [])

  useEffect(() => {
    const cv = ref.current
    const box = cv?.parentElement
    if (!cv || !box || window.matchMedia(TOUCH).matches) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const GAP = 18
    let W = 0, H = 0, cols = 0, rows = 0, px = -9999, py = -9999, over = false, raf = 0, seen = true
    let heat = new Float32Array(0)
    let tint: string[] = [], tintDark: boolean | null = null, last = 0

    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = box.clientWidth, h = box.clientHeight
      // A phone fires resize every time its address bar slides; the box itself has not changed then.
      if (w === W && h === H) return
      W = w; H = h
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cols = Math.ceil(W / GAP) + 1; rows = Math.ceil(H / GAP) + 1
      heat = new Float32Array(cols * rows)
      tintDark = null
    }
    const frame = (t: number) => {
      raf = 0
      if (!seen) return
      // The slow wave needs no more than ~20 frames a second; under the pointer it runs at full rate.
      if (!over && t - last < 48) { raf = requestAnimationFrame(frame); return }
      last = t
      const dark = document.documentElement.classList.contains('dark')
      if (dark !== tintDark) {
        const a = dark ? [214, 196, 85] : [168, 152, 31], b = dark ? [79, 217, 138] : [46, 169, 93]
        tint = Array.from({ length: cols }, (_, i) => {
          const m = (i * GAP) / W
          return `rgb(${Math.round(a[0] + (b[0] - a[0]) * m)},${Math.round(a[1] + (b[1] - a[1]) * m)},${Math.round(a[2] + (b[2] - a[2]) * m)})`
        })
        tintDark = dark
      }
      // Only the rows near the screen are drawn: on a phone the field is several screens tall.
      const top = -box.getBoundingClientRect().top
      const j0 = Math.max(0, Math.floor((top - 240) / GAP)), j1 = Math.min(rows, Math.ceil((top + window.innerHeight + 240) / GAP))
      if (j1 <= j0) { raf = requestAnimationFrame(frame); return }
      ctx.clearRect(0, j0 * GAP - 12, W, (j1 - j0) * GAP)
      // Column by column, so the colour is set once per column and not once per dot.
      for (let i = 0; i < cols; i++) {
        ctx.fillStyle = tint[i]
        for (let j = j0; j < j1; j++) {
          const x = i * GAP, y = j * GAP, k = j * cols + i
          let target = 0
          if (over) { const dx = x - px, dy = y - py, d2 = dx * dx + dy * dy; if (d2 < 52000) target = Math.exp(-d2 / 9000) }
          if (!still) target += 0.1 + 0.1 * Math.sin(x * 0.012 + y * 0.009 + t * 0.0009)
          const h = (heat[k] += (target - heat[k]) * (over ? 0.12 : 0.3))
          ctx.globalAlpha = Math.min(0.95, 0.1 + h * 0.9)
          const s = 1.3 + h * 3.6, lift = h * 7
          ctx.fillRect(x - s / 2 - lift * 0.5, y - s / 2 - lift, s, s)
        }
      }
      ctx.globalAlpha = 1
      if (!still || over) raf = requestAnimationFrame(frame)
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame) }
    const move = (e: PointerEvent) => { const q = box.getBoundingClientRect(); px = e.clientX - q.left; py = e.clientY - q.top; over = true; kick() }
    const leave = () => { over = false }
    const resize = () => { size(); kick() }
    // Off screen the loop stops, so the page does not draw two canvases nobody sees.
    const io = new IntersectionObserver(es => { seen = es[0].isIntersecting; if (seen) kick() })

    size(); kick(); io.observe(box)
    box.addEventListener('pointermove', move)
    box.addEventListener('pointerleave', leave)
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(raf); io.disconnect()
      box.removeEventListener('pointermove', move)
      box.removeEventListener('pointerleave', leave)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <>
      <canvas ref={ref} aria-hidden="true" className="dots-canvas pointer-events-none absolute inset-0 h-full w-full" />
      <div ref={auto} aria-hidden="true" className="dots-auto">
        {Array.from({ length: bands }, (_, i) => <i key={i} style={{ top: i * BAND, animationDelay: `${-((bands - i) * 0.25) % 5}s` }} />)}
      </div>
    </>
  )
}
