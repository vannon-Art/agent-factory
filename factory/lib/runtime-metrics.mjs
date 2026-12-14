// Was die Runtime ueber sich selbst weiss: Speicher, Uptime, Event-Loop-Lag.
//
// Das Histogramm laeuft ab dem ersten Aufruf mit 20-ms-Aufloesung. Es ist
// billig (Sampling im Hintergrund, keine Messung pro Request) und dauerhaft
// an, weil ein Lag-Wert nachtraeglich nicht zu erfinden ist.
//
// Kein Wert wird geschaetzt: `process.memoryUsage()` sind echte Bytes,
// `monitorEventLoopDelay` sind echte Nanosekunden.
import { monitorEventLoopDelay } from 'node:perf_hooks'

const histogram = monitorEventLoopDelay({ resolution: 20 })
const WINDOW_MS = 1000
let started = false
let timer = null

// Ein rollierendes Fenster statt eines kumulativen Histogramms. Kumulativ
// enthaelt der p99 auch den Kaltstart (hier 9,7 s) und behauptet tagelang
// einen Lag, den niemand mehr hat. Der Wert soll sagen, wie es **jetzt** steht.
export function startRuntimeMetrics() {
  if (started) return
  histogram.enable()
  timer = setInterval(() => histogram.reset(), WINDOW_MS)
  timer.unref()
  started = true
}

const nsToMs = (ns) => Math.round((Number(ns) / 1e6) * 10) / 10

export function runtimeMetrics() {
  startRuntimeMetrics()
  const memory = process.memoryUsage()
  return {
    pid: process.pid,
    uptimeSec: Math.round(process.uptime()),
    rssBytes: memory.rss,
    heapUsedBytes: memory.heapUsed,
    heapTotalBytes: memory.heapTotal,
    externalBytes: memory.external,
    // Letztes 1-s-Fenster. Ein leerer Lauf zeigt, was der Host ohnehin tut;
    // ein Lauf unter Last zeigt die Blockade, die er selbst verursacht.
    // Ohne Sample gibt es keinen p99: `null` statt 0, sonst luegt der Wert.
    eventLoop: {
      windowMs: WINDOW_MS,
      p50Ms: histogram.count ? nsToMs(histogram.percentile(50)) : null,
      p95Ms: histogram.count ? nsToMs(histogram.percentile(95)) : null,
      p99Ms: histogram.count ? nsToMs(histogram.percentile(99)) : null,
      maxMs: histogram.count ? nsToMs(histogram.max) : null,
      samples: histogram.count,
    },
    measuredAt: new Date().toISOString(),
  }
}
