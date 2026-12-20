"use client"

//! Daylight Dial by Louis Studios (https://studios.lou15.com/), adapted for Whiteout.
import * as React from "react"

export type DaylightDialValue = "light" | "dark"

export interface DaylightDialProps {
  value: DaylightDialValue
  onChange: (value: DaylightDialValue) => void
  label?: string
}

const NIGHT_ANGLE = -55.5
const DAY_ANGLE = 55.5
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const radians = (degrees: number) => degrees * Math.PI / 180

// Pixel cells on the same grid let the crescent travel into the sun.
const moon = ["....##.", "...###.", "...###.", "...###.", "#..###.", ".####..", "..##..."]
const sun = ["...#...", ".#.#.#.", "..###..", "#######", "..###..", ".#.#.#.", "...#..."]
const cells = (rows: string[]) => rows.flatMap((row, y) =>
  Array.from(row).flatMap((cell, x) => cell === "#" ? [{ x: x - 3, y: y - 3 }] : []),
)
const moonCells = cells(moon)
const sunCells = cells(sun)
const availableMoon = new Set(moonCells)
const particles = sunCells.map(end => {
  const distance = (point: typeof end) => (point.x - end.x) ** 2 + (point.y - end.y) ** 2
  const [start] = Array.from(availableMoon.size ? availableMoon : moonCells).sort((a, b) => distance(a) - distance(b))
  availableMoon.delete(start)
  return { start, end }
})

const mix = (a: number, b: number, progress: number) => a + (b - a) * progress
function color(night: number[], day: number[], progress: number) {
  return `rgb(${night.map((part, i) => Math.round(mix(part, day[i], progress))).join(",")})`
}

function paint(canvas: HTMLCanvasElement, progress: number) {
  const context = canvas.getContext("2d")
  const width = canvas.clientWidth
  if (!context || !width) return
  const edge = Math.round(width * Math.min(window.devicePixelRatio || 1, 3))
  if (canvas.width !== edge) canvas.width = canvas.height = edge
  context.setTransform(edge / 80, 0, 0, edge / 80, edge / 2, edge * .54)
  context.clearRect(-40, -44, 80, 88)

  const angle = radians(mix(NIGHT_ANGLE, DAY_ANGLE, progress))
  const accent = color([164, 226, 226], [119, 60, 0], progress)
  const circle = (x: number, y: number, radius: number, fill: string | CanvasGradient) => {
    context.fillStyle = fill
    context.beginPath()
    context.arc(x, y, radius, 0, 2 * Math.PI)
    context.fill()
  }
  circle(0, 0, 27, color([5, 8, 10], [132, 150, 156], progress))
  const face = context.createLinearGradient(0, -26, 0, 26)
  face.addColorStop(0, color([67, 78, 83], [255, 255, 255], progress))
  face.addColorStop(1, color([25, 30, 34], [204, 217, 222], progress))
  circle(0, 0, 25, face)

  context.lineCap = "round"
  context.strokeStyle = color([128, 143, 150], [98, 120, 128], progress)
  context.lineWidth = .65
  context.beginPath()
  for (let tick = 0; tick < 48; tick += 1) {
    const theta = angle + tick * 2 * Math.PI / 48
    context.moveTo(Math.sin(theta) * 21, -Math.cos(theta) * 21)
    context.lineTo(Math.sin(theta) * 23.7, -Math.cos(theta) * 23.7)
  }
  context.stroke()
  for (let dot = -6; dot <= 6; dot += 1) {
    const theta = radians(dot * 10)
    const lit = Math.abs(theta - angle) < .14
    circle(Math.sin(theta) * 34, -Math.cos(theta) * 34,
      lit ? 1.7 : 1.05, lit ? accent : color([103, 122, 132], [109, 125, 130], progress))
  }
  context.strokeStyle = accent
  context.lineWidth = 2.65
  context.beginPath()
  context.moveTo(Math.sin(angle) * 13, -Math.cos(angle) * 13)
  context.lineTo(Math.sin(angle) * 19, -Math.cos(angle) * 19)
  context.stroke()

  for (const [i, { start, end }] of particles.entries()) {
    const p = clamp(progress * 1.25 - (i % 5) * .0625)
    context.fillStyle = color([209, 221, 244], [157, 76, 1], p)
    context.fillRect(mix(start.x, end.x, p) * 2.35 - 1.05,
      mix(start.y, end.y, p) * 2.35 - 1.05, 2.1, 2.1)
  }
}

export function DaylightDial({ value, onChange, label = "Light theme" }: DaylightDialProps) {
  const canvas = React.useRef<HTMLCanvasElement>(null)
  const visual = React.useRef(value === "light" ? 1 : 0)
  const gesture = React.useRef<{ pointer: number; x: number } | null>(null)
  const suppressClick = React.useRef(false)
  const [drag, setDrag] = React.useState<number | null>(null)
  const destination = drag ?? (value === "light" ? 1 : 0)

  React.useEffect(() => {
    const element = canvas.current
    if (!element) return
    let frame = 0
    const initial = visual.current
    const start = performance.now()
    const duration = drag !== null || matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300
    const draw = (now: number) => {
      const elapsed = duration ? clamp((now - start) / duration) : 1
      visual.current = mix(initial, destination, 1 - (1 - elapsed) ** 3)
      paint(element, visual.current)
      if (elapsed < 1) frame = requestAnimationFrame(draw)
    }
    draw(start)
    const resize = new ResizeObserver(() => paint(element, visual.current))
    resize.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
    }
  }, [destination, drag])

  function progress(event: React.PointerEvent<HTMLButtonElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const relativeX = event.clientX - bounds.left - bounds.width / 2
    const relativeY = bounds.top + bounds.width * .54 - event.clientY
    const degrees = Math.atan2(relativeX, Math.max(relativeY, bounds.width * .22)) * 180 / Math.PI
    return clamp((degrees - NIGHT_ANGLE) / (DAY_ANGLE - NIGHT_ANGLE))
  }

  return (
    <button type="button" className="daylight-dial" role="switch" aria-label={label}
      aria-checked={value === "light"} title="Light theme. Click or turn the dial."
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        suppressClick.current = false
        gesture.current = { pointer: event.pointerId, x: event.clientX }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        if (gesture.current?.pointer !== event.pointerId) return
        if (Math.abs(event.clientX - gesture.current.x) < 4 && drag === null) return
        setDrag(progress(event))
      }}
      onPointerUp={event => {
        if (gesture.current?.pointer !== event.pointerId) return
        suppressClick.current = drag !== null || Math.abs(event.clientX - gesture.current.x) >= 4
        if (suppressClick.current) onChange(progress(event) < .5 ? "dark" : "light")
        gesture.current = null
        setDrag(null)
      }}
      onLostPointerCapture={() => {
        gesture.current = null
        setDrag(null)
      }}
      onClick={event => {
        if (event.detail !== 0 && suppressClick.current) {
          suppressClick.current = false
          return
        }
        onChange(value === "light" ? "dark" : "light")
      }}
      onKeyDown={event => {
        const previous = ["ArrowLeft", "ArrowDown", "Home"].includes(event.key)
        const next = ["ArrowRight", "ArrowUp", "End"].includes(event.key)
        if (previous || next) {
          event.preventDefault()
          onChange(next ? "light" : "dark")
        }
      }}>
      <canvas ref={canvas} aria-hidden="true" />
      <span aria-hidden="true">Theme</span>
    </button>
  )
}

export default DaylightDial
